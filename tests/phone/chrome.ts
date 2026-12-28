import { setTimeout as wait } from 'node:timers/promises'
import { AndroidPhone, shell } from './phones.ts'
import type { Facts } from './walk.ts'
import type { Browser } from './webdriver.ts'

const CHROME = 'com.android.chrome'
const PORT = 9333
const START_LIMIT = 60_000
const ANSWER_LIMIT = 120_000
const PAGE_LIMIT = 60_000
const TAP_LIMIT = 15_000
const CLICK_LIMIT = 5000
/** On a slow computer, the keyboard came after 7 seconds. */
const KEYBOARD_LIMIT = 20_000
/** Chrome needs this time to write what it still holds in memory. */
const LEAVE_TIME = 5000
/** A control that stays in its place for this time is ready for a tap. */
const STILL_TIME = 300

type Values = Readonly<Record<string, unknown>>

interface Target {
  readonly type: string
  readonly url: string
  readonly webSocketDebuggerUrl: string
}

interface Answer {
  readonly id?: number
  readonly method?: string
  readonly params?: Values
  readonly result?: Values
  readonly error?: { readonly message: string }
}

interface Evaluated {
  readonly result?: { readonly value?: unknown }
  readonly exceptionDetails?: {
    readonly text: string
    readonly exception?: { readonly description?: string }
  }
}

/** One page of Chrome, over the protocol of its developer tools. */
export class ChromeTab implements Browser {
  /** What the page and its network said, for a search after a fault. */
  readonly messages: string[] = []
  readonly #socket: WebSocket
  readonly #waiting = new Map<number, (answer: Answer) => void>()
  #count = 0

  private constructor(socket: WebSocket) {
    this.#socket = socket
    socket.addEventListener('message', ({ data }) => {
      const answer = JSON.parse(String(data)) as Answer
      if (answer.id === undefined) this.#keep(answer)
      else this.#waiting.get(answer.id)?.(answer)
    })
  }

  static async connect(url: string): Promise<ChromeTab> {
    const socket = new WebSocket(url)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    const tab = new ChromeTab(socket)
    for (const domain of ['Runtime', 'Page', 'Log', 'Network']) {
      await tab.#send(`${domain}.enable`)
    }
    return tab
  }

  close(): void {
    this.#socket.close()
  }

  #keep({ method, params = {} }: Answer): void {
    const kinds = ['Runtime.exceptionThrown', 'Log.entryAdded']
    const isCall = method === 'Runtime.consoleAPICalled'
    const isBad =
      isCall && ['error', 'warning'].includes(String(params['type']))
    if (!isBad && !kinds.includes(method ?? '')) return
    this.messages.push(`${method}: ${JSON.stringify(params).slice(0, 900)}`)
  }

  async #send(method: string, params: Values = {}): Promise<Values> {
    const id = ++this.#count
    const answer = await new Promise<Answer>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id)
        reject(new Error(`Chrome gives no answer to ${method}.`))
      }, ANSWER_LIMIT)
      this.#waiting.set(id, (found) => {
        clearTimeout(timer)
        this.#waiting.delete(id)
        resolve(found)
      })
      this.#socket.send(JSON.stringify({ id, method, params }))
    })
    if (answer.error) throw new Error(`${method}: ${answer.error.message}`)
    return answer.result ?? {}
  }

  async run<Input extends readonly unknown[], Output>(
    work: (...input: Input) => Output,
    ...input: Input
  ): Promise<Awaited<Output>> {
    const { result, exceptionDetails } = (await this.#send('Runtime.evaluate', {
      expression: `(${work.toString()})(...${JSON.stringify(input)})`,
      awaitPromise: true,
      returnByValue: true,
    })) as Evaluated
    if (exceptionDetails) {
      const { text, exception } = exceptionDetails
      throw new Error(exception?.description ?? text)
    }
    return result?.value as Awaited<Output>
  }

  /** Leaves this page and waits until the next one can answer. */
  async #leave(method: string, params?: Values): Promise<void> {
    const mark = () => void Object.assign(window, { isOldPage: true })
    await this.run(mark).catch(() => undefined)
    await this.#send(method, params)
    const end = Date.now() + PAGE_LIMIT
    while (Date.now() < end) {
      const isNew = await this.run(
        () => !('isOldPage' in window) && document.readyState !== 'loading',
      ).catch(() => false)
      if (isNew) return
      await wait(100)
    }
    throw new Error('Chrome opens no new page.')
  }

  open(url: string): Promise<void> {
    return this.#leave('Page.navigate', { url })
  }

  reload(): Promise<void> {
    return this.#leave('Page.reload')
  }

  async tap(find: string): Promise<void> {
    const end = Date.now() + TAP_LIMIT
    let last = ''
    for (;;) {
      const { x, y, fault } = await this.run(spotOf, find)
      // The keyboard and a new notice move the page. A person waits for that too.
      const isStill = last === `${x} ${y}`
      last = `${x} ${y}`
      if (!fault && isStill) {
        const point = [{ x, y }]
        const type = 'Input.dispatchTouchEvent'
        await this.run(awaitClick, find)
        await this.#send(type, { type: 'touchStart', touchPoints: point })
        await this.#send(type, { type: 'touchEnd', touchPoints: [] })
        return this.#seeClick(find)
      }
      if (Date.now() > end) throw new Error(`No tap on ${find}. ${fault}`)
      await wait(STILL_TIME)
    }
  }

  /**
   * Chrome sent one click 0.2 seconds after the finger. The next step must not come
   * first, because the late click then hits another control.
   */
  async #seeClick(find: string): Promise<void> {
    const end = Date.now() + CLICK_LIMIT
    while (Date.now() < end) {
      const hit = await this.run(
        () => (window as Window & { tapHit?: string }).tapHit,
      )
      if (hit === find) return
      if (hit) throw new Error(`The tap on ${find} hit ${hit}`)
      await wait(50)
    }
    throw new Error(`The tap on ${find} gave no click.`)
  }

  async type(find: string, text: string): Promise<void> {
    await this.run((xpath: string) => {
      const kind = XPathResult.FIRST_ORDERED_NODE_TYPE
      const found = document.evaluate(xpath, document, null, kind)
      const field = found.singleNodeValue
      const isField =
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement
      if (!isField) throw new Error(`No field: ${xpath}`)
      field.focus()
      field.select()
    }, find)
    await this.#seeKeyboard()
    await this.#send('Input.insertText', { text })
  }

  /** A person writes with the keyboard, so it is there before the text. */
  async #seeKeyboard(): Promise<void> {
    const end = Date.now() + KEYBOARD_LIMIT
    const isOpen = () => (visualViewport?.height ?? 0) < innerHeight
    while (Date.now() < end && !(await this.run(isOpen))) await wait(100)
  }
}

/** Notes in the page which control gets the next click. */
function awaitClick(xpath: string): void {
  const kind = XPathResult.FIRST_ORDERED_NODE_TYPE
  const control = document.evaluate(xpath, document, null, kind).singleNodeValue
  Object.assign(window, { tapHit: '' })
  const keep = ({ target }: Event) => {
    const isHit = control?.contains(target as Node)
    const other = (target as Element).outerHTML.slice(0, 200)
    Object.assign(window, { tapHit: isHit ? xpath : other })
  }
  addEventListener('click', keep, { capture: true, once: true })
  // A finger that stays for half a second gives a menu and no click.
  addEventListener(
    'contextmenu',
    () => Object.assign(window, { tapHit: 'nothing, it was a long press' }),
    { capture: true, once: true },
  )
}

/** The middle of the control, when nothing lies on top of it. */
function spotOf(xpath: string) {
  const kind = XPathResult.FIRST_ORDERED_NODE_TYPE
  const found = document.evaluate(xpath, document, null, kind).singleNodeValue
  if (!(found instanceof Element)) {
    return { x: 0, y: 0, fault: 'The page has no such control.' }
  }
  found.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  const box = found.getBoundingClientRect()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const top = document.elementFromPoint(x, y)
  const isFree = top !== null && found.contains(top)
  const fault = isFree ? '' : `On top is ${top?.outerHTML.slice(0, 200)}`
  // The keyboard can move the visible part of the page. Chrome counts a tap from there.
  const { offsetLeft = 0, offsetTop = 0 } = visualViewport ?? {}
  return { x: x - offsetLeft, y: y - offsetTop, fault }
}

/** Chrome for Android in an emulator. The image with Google services has it. */
export class ChromePhone extends AndroidPhone {
  override readonly name: string = 'Chrome on Android'
  tab?: ChromeTab

  override async start(): Promise<ChromeTab> {
    const flags = [
      '--disable-fre --no-first-run --no-default-browser-check',
      '--remote-allow-origins=*',
    ].join(' ')
    const file = '/data/local/tmp/chrome-command-line'
    shell('adb', 'shell', `echo "chrome ${flags}" > ${file}`)
    shell('adb', 'shell', 'am', 'set-debug-app', '--persistent', CHROME)
    return this.#open('about:blank')
  }

  override async restart(): Promise<ChromeTab> {
    // A person leaves an app before they swipe it away.
    shell('adb', 'shell', 'input', 'keyevent', 'KEYCODE_HOME')
    await wait(LEAVE_TIME)
    this.kill()
    await wait(2000)
    return this.#open(`${this.site.address}/`)
  }

  async #open(url: string): Promise<ChromeTab> {
    const view = `-a android.intent.action.VIEW -d '${url}'`
    const app = `${CHROME}/com.google.android.apps.chrome.Main`
    shell('adb', 'shell', `am start ${view} -n ${app}`)
    const socket = 'localabstract:chrome_devtools_remote'
    shell('adb', 'forward', `tcp:${PORT}`, socket)
    const end = Date.now() + START_LIMIT
    while (Date.now() < end) {
      const tab = await this.#visibleTab(url)
      if (tab) {
        this.tab = tab
        await this.#leaveQuestions()
        return tab
      }
      await wait(1000)
    }
    throw new Error(`Chrome shows no page of ${url}`)
  }

  async #visibleTab(url: string): Promise<ChromeTab | undefined> {
    const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(
      async (answer) => (await answer.json()) as Target[],
      () => [],
    )
    for (const target of targets) {
      if (target.type !== 'page' || !target.url.startsWith(url)) continue
      const tab = await ChromeTab.connect(target.webSocketDebuggerUrl)
      const isShown = () => document.visibilityState === 'visible'
      if (await tab.run(isShown)) return tab
      tab.close()
    }
    return undefined
  }

  /** Chrome asks about notices and accounts on top of the first page. */
  async #leaveQuestions(): Promise<void> {
    const no = /^(No thanks|Not now|Don.t allow|Got it|Skip)$/i
    for (let quiet = 0; quiet < 2; ) {
      quiet = (await this.tapOnScreen(no)) ? 0 : quiet + 1
      await wait(700)
    }
  }

  override kill(): void {
    this.tab?.close()
    this.tab = undefined
    shell('adb', 'shell', 'am', 'force-stop', CHROME)
  }

  override stop(): void {
    this.kill()
  }

  /** Chrome decides by itself if the data stays, and asks nobody. */
  override allowData(): Promise<Facts> {
    return Promise.resolve({ 'the browser asks': false })
  }

  override async showMenu(): Promise<Facts> {
    const isOpen = await this.tapOnScreen(/^Customize and control/)
    if (!isOpen) throw new Error(`No menu button: ${this.textsOnScreen()}`)
    this.picture('menu-1')
    const menu = this.textsOnScreen()
    shell('adb', 'shell', 'input', 'keyevent', 'KEYCODE_BACK')
    return { menu }
  }
}
