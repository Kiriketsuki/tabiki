import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Browser } from './webdriver.ts'

/**
 * Drives a page of Safari without safaridriver. The driver opens a window with
 * empty storage only, and its session ends when Safari stops. Here the local
 * server adds one script to the page. The script asks the server for work and
 * sends the answer back, so it also runs in the app on the home screen.
 */

const FOLDER = '/phone-check/'
const ANSWER_LIMIT = 200_000
const PAGE_LIMIT = 180_000
const TAP_LIMIT = 15_000
/** The page asks again after this time, so no request stays open for long. */
const HOLD_TIME = 10_000

interface PageOfTabiki {
  readonly id: string
  readonly mode: 'app' | 'tab'
}

interface Work {
  readonly name: string
  readonly source: string
  readonly answer: (text: string) => void
}

/** Runs in the page, before the app. It must not use anything from outside. */
async function askForWork(folder: string): Promise<never> {
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms))
  // Everything that the page says about a fault, for the report of the walk.
  const faults: string[] = []
  Object.assign(window, { phoneFaults: faults })
  const keep = (kind: string, ...words: unknown[]) => {
    const text = words
      .map((word) =>
        word instanceof Error ? `${word.message} ${word.stack}` : String(word),
      )
      .join(' ')
    const time = Math.round(performance.now() / 1000)
    faults.push(`${time} s ${kind}: ${text.slice(0, 700)}`)
  }
  addEventListener('error', (event) =>
    keep('error', event.error, event.message),
  )
  addEventListener('unhandledrejection', (event) =>
    keep('rejection', event.reason),
  )
  for (const name of ['webglcontextlost', 'webglcontextrestored']) {
    addEventListener(name, () => keep(name, location.pathname), true)
  }
  document.addEventListener('visibilitychange', () =>
    keep('visibility', document.visibilityState),
  )
  for (const name of ['error', 'warn'] as const) {
    const say = console[name].bind(console)
    console[name] = (...words: unknown[]) => {
      keep(name, ...words)
      say(...words)
    }
  }
  const isApp = matchMedia('(display-mode: standalone)').matches
  const page = new URLSearchParams({
    id: String(Math.random()),
    mode: isApp ? 'app' : 'tab',
  })
  for (;;) {
    try {
      if (document.visibilityState !== 'visible') {
        await pause(200)
        continue
      }
      const next = await fetch(`${folder}next?${page}`, { cache: 'no-store' })
      if (next.status !== 200) {
        await pause(50)
        continue
      }
      const name = await next.text()
      const answer = await import(`${folder}${name}.js`)
        .then((work: { default: () => unknown }) => work.default())
        .then(
          (value) => ({ value }),
          (error) => ({ fault: String(error) }),
        )
      const body = JSON.stringify(answer)
      await fetch(`${folder}answer/${name}`, { method: 'POST', body })
    } catch {
      await pause(300)
    }
  }
}

/** Clicks on the middle of the control, when nothing lies on top of it. */
async function tapInPage(xpath: string, limit: number): Promise<void> {
  const end = performance.now() + limit
  const kind = XPathResult.FIRST_ORDERED_NODE_TYPE
  for (;;) {
    let fault = 'The page has no such control.'
    const found = document.evaluate(xpath, document, null, kind).singleNodeValue
    if (found instanceof Element) {
      found.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      const { x, y, width, height } = found.getBoundingClientRect()
      const top = document.elementFromPoint(x + width / 2, y + height / 2)
      if (top && found.contains(top)) {
        const event = { bubbles: true, cancelable: true, view: window }
        top.dispatchEvent(new MouseEvent('click', event))
        return
      }
      fault = `On top of it is ${top?.outerHTML.slice(0, 200)}`
    }
    if (performance.now() > end) throw new Error(`No tap on ${xpath}. ${fault}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

function typeInPage(xpath: string, text: string): void {
  const kind = XPathResult.FIRST_ORDERED_NODE_TYPE
  const field = document.evaluate(xpath, document, null, kind).singleNodeValue
  if (!(field instanceof HTMLInputElement)) throw new Error(`No ${xpath}.`)
  field.focus()
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.dispatchEvent(new Event('change', { bubbles: true }))
}

export class SafariTab implements Browser {
  /** The server puts this into each page. */
  readonly tag = `<script src="${FOLDER}start.js"></script>`
  /**
   * The simulator has no flight mode, so Safari still believes that it has a
   * signal. The app then waits for map tiles that never come. This script runs
   * before the app and tells it what Safari tells it in flight mode.
   */
  isInFlightMode = false
  readonly #work = new Map<string, Work>()
  #page?: PageOfTabiki
  #next?: Work
  #hold?: ServerResponse
  #onPage: (() => void) | undefined

  /** Answers a request of the script. It says no to a request of the app. */
  take(request: IncomingMessage, response: ServerResponse): boolean {
    const { pathname, searchParams } = new URL(
      request.url ?? '/',
      'http://localhost',
    )
    if (!pathname.startsWith(FOLDER)) return false
    const name = pathname.slice(FOLDER.length)
    if (name === 'start.js') {
      const start = `void (${askForWork.toString()})('${FOLDER}')`
      const signal = this.isInFlightMode
        ? "Object.defineProperty(navigator, 'onLine', { get: () => false });"
        : ''
      this.#send(response, signal + start)
    } else if (name === 'next') {
      this.#meet(response, {
        id: searchParams.get('id') ?? '',
        mode: searchParams.get('mode') === 'app' ? 'app' : 'tab',
      })
    } else if (name.startsWith('answer/')) {
      this.#read(request, response, name.slice('answer/'.length))
    } else {
      const source = this.#work.get(name.replace(/\.js$/, ''))?.source
      if (source) this.#send(response, source)
      else response.writeHead(404).end()
    }
    return true
  }

  #send(response: ServerResponse, script: string): void {
    response.writeHead(200, {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    response.end(script)
  }

  #meet(response: ServerResponse, page: PageOfTabiki): void {
    this.#hold?.writeHead(204).end()
    this.#hold = response
    const isNew = page.id !== this.#page?.id
    this.#page = page
    const timer = setTimeout(() => {
      if (this.#hold !== response) return
      this.#hold = undefined
      response.writeHead(204).end()
    }, HOLD_TIME)
    response.once('close', () => {
      clearTimeout(timer)
      if (this.#hold === response) this.#hold = undefined
    })
    if (isNew) this.#onPage?.()
    this.#give()
  }

  #give(): void {
    if (!this.#next || !this.#hold) return
    this.#hold.writeHead(200, { 'Cache-Control': 'no-store' })
    this.#hold.end(this.#next.name)
    this.#hold = undefined
    this.#next = undefined
  }

  #read(
    request: IncomingMessage,
    response: ServerResponse,
    name: string,
  ): void {
    const parts: Buffer[] = []
    request.on('data', (part: Buffer) => parts.push(part))
    request.on('end', () => {
      response.writeHead(204).end()
      this.#work.get(name)?.answer(Buffer.concat(parts).toString())
      this.#work.delete(name)
    })
  }

  /** Waits until a new page of this kind asks for work. */
  async meet(
    start: () => Promise<void> | void,
    mode?: PageOfTabiki['mode'],
    limit = PAGE_LIMIT,
  ): Promise<void> {
    const old = this.#page?.id
    const isThere = () =>
      this.#page !== undefined &&
      this.#page.id !== old &&
      (mode === undefined || this.#page.mode === mode)
    const isMet = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('No new page of Tabiki asks for work.')),
        limit,
      )
      this.#onPage = () => {
        if (!isThere()) return
        clearTimeout(timer)
        this.#onPage = undefined
        resolve()
      }
    })
    // A start that fails ends this at once, and nobody waits for the page then.
    isMet.catch(() => undefined)
    await start()
    await isMet
  }

  async run<Input extends readonly unknown[], Output>(
    work: (...input: Input) => Output,
    ...input: Input
  ): Promise<Awaited<Output>> {
    const name = randomUUID()
    const source = `export default () => (${work.toString()})(...${JSON.stringify(input)})`
    const text = await new Promise<string>((resolve, reject) => {
      const limit = setTimeout(() => {
        this.#work.delete(name)
        // Another piece of work can wait there by now.
        if (this.#next?.name === name) this.#next = undefined
        reject(new Error('The page gives no answer.'))
      }, ANSWER_LIMIT)
      const answer = (found: string) => {
        clearTimeout(limit)
        resolve(found)
      }
      this.#next = { name, source, answer }
      this.#work.set(name, this.#next)
      this.#give()
    })
    const { value, fault } = JSON.parse(text) as {
      value?: Awaited<Output>
      fault?: string
    }
    if (fault) throw new Error(fault)
    return value as Awaited<Output>
  }

  /** The page answers first and leaves then, because a new page loses it. */
  async open(url: string): Promise<void> {
    const leave = (next: string) => {
      setTimeout(() => location.assign(next), 50)
    }
    await this.meet(() => {
      this.run(leave, url).catch(() => undefined)
    })
  }

  async reload(): Promise<void> {
    const leave = () => {
      setTimeout(() => location.reload(), 50)
    }
    await this.meet(() => {
      this.run(leave).catch(() => undefined)
    })
  }

  async tap(find: string): Promise<void> {
    await this.run(tapInPage, find, TAP_LIMIT)
  }

  async type(find: string, text: string): Promise<void> {
    await this.run(typeInPage, find, text)
  }
}
