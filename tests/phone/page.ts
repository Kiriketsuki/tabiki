import type { Browser } from './webdriver.ts'

/** A visible element: a CSS selector, and a text that it must contain. */
export interface Sight {
  readonly css: string
  readonly text?: string
}

interface Watch {
  start?: number
  end?: number
}

type WatchedWindow = Window & { phoneCheck?: Watch }

/** The virtual iPhone on a slow Mac sometimes needs a minute for one page. */
const WAIT_LIMIT = Number(process.env['PHONE_WAIT_LIMIT'] ?? 60_000)

/** What a screen reader can say. It says nothing of a window that is closed. */
const CONTROL =
  '//*[self::button or self::a or @role="button"][not(ancestor::dialog[not(@open)])]'

/** The control with this name, as a person reads it on the screen. */
export function control(name: string): string {
  return `${CONTROL}[@aria-label="${name}" or (not(@aria-label) and normalize-space(.)="${name}")]`
}

/** The control that says this text and more, for example a row of a list. */
export function row(text: string): string {
  return `${CONTROL}[contains(normalize-space(.), "${text}")]`
}

/** The field with this label. */
export function field(label: string): string {
  return `//*[@id=//label[normalize-space(.)="${label}"]/@for]`
}

/** The tab with this name. Its style can change the size of the letters. */
export function tab(name: string): string {
  return `//*[@role="tab"][normalize-space(.)="${name}" or normalize-space(.)="${name.toLowerCase()}"]`
}

/** The same element, but only in the window that is open. */
export function inWindow(find: string): string {
  return `//*[self::dialog[@open] or @role="dialog"]${find}`
}

export class Page {
  readonly driver: Browser

  constructor(driver: Browser) {
    this.driver = driver
  }

  /** Waits for the sight. The answer is the age of the page in milliseconds. */
  async see(sight: Sight, limit = WAIT_LIMIT): Promise<number> {
    const age = await this.driver.run(
      ({ css, text }: Sight, limit: number) =>
        new Promise<number | null>((resolve) => {
          const end = performance.now() + limit
          const look = () => {
            const isSeen = [
              ...document.querySelectorAll<HTMLElement>(css),
            ].some(
              (element) =>
                element.getClientRects().length > 0 &&
                (!text || element.innerText.includes(text)),
            )
            if (isSeen) resolve(performance.now())
            else if (performance.now() > end) resolve(null)
            else setTimeout(look, 30)
          }
          look()
        }),
      sight,
      limit,
    )
    if (age === null) {
      throw new Error(`Not on the screen: ${sight.css} "${sight.text ?? ''}"`)
    }
    return age
  }

  async tap(name: string): Promise<void> {
    await this.driver.tap(control(name))
  }

  /**
   * Taps and waits for the sight. The page itself holds the clock, so the time
   * runs from the click to the first frame with the sight, without the driver.
   */
  async timeTap(xpath: string, sight: Sight): Promise<number> {
    await this.driver.run(({ css, text }: Sight) => {
      const watch: Watch = {}
      ;(window as WatchedWindow).phoneCheck = watch
      const look = () => {
        const isSeen = [...document.querySelectorAll<HTMLElement>(css)].some(
          (element) =>
            element.getClientRects().length > 0 &&
            (!text || element.innerText.includes(text)),
        )
        if (isSeen) watch.end = performance.now()
        else requestAnimationFrame(look)
      }
      addEventListener(
        'click',
        () => {
          watch.start = performance.now()
          requestAnimationFrame(look)
        },
        { capture: true, once: true },
      )
    }, sight)
    await this.driver.tap(xpath)
    await this.see(sight)
    const time = await this.driver.run(async () => {
      const watch = (window as WatchedWindow).phoneCheck
      for (let turn = 0; turn < 100 && !watch?.end; turn++) {
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      return watch?.start && watch.end ? watch.end - watch.start : null
    })
    if (time === null) throw new Error('The page saw no tap.')
    return time
  }

  /** Gives a file to the app in the way that a choice of a person does. */
  async chooseFile(
    css: string,
    name: string,
    type: string,
    bytes: Buffer,
  ): Promise<void> {
    await this.driver.run(
      (css: string, name: string, type: string, base64: string) => {
        const input = document.querySelector<HTMLInputElement>(css)
        if (!input) throw new Error(`No file field: ${css}`)
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        const files = new DataTransfer()
        files.items.add(new File([bytes], name, { type }))
        input.files = files.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      },
      css,
      name,
      type,
      bytes.toString('base64'),
    )
  }

  /** Sets a field whose picker belongs to the phone and not to the page. */
  async choose(css: string, value: string): Promise<void> {
    await this.driver.run(
      (css: string, value: string) => {
        const field = document.querySelector<
          HTMLInputElement | HTMLSelectElement
        >(css)
        if (!field) throw new Error(`No field: ${css}`)
        field.value = value
        if (field.value !== value) throw new Error(`${css} has no ${value}.`)
        field.dispatchEvent(new Event('input', { bubbles: true }))
        field.dispatchEvent(new Event('change', { bubbles: true }))
      },
      css,
      value,
    )
  }
}
