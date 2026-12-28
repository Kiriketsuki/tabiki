import { setTimeout as wait } from 'node:timers/promises'

/** A small client for the WebDriver protocol, which geckodriver speaks. */

interface Session {
  readonly sessionId: string
}

interface DriverFault {
  readonly error?: string
  readonly message?: string
}

/** The name that the WebDriver standard gives to a reference to an element. */
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf'
const COMMAND_LIMIT = 120_000
const SCRIPT_LIMIT = 90_000
const TAP_LIMIT = 15_000

/** What the walk needs from a page, no matter who drives the browser. */
export interface Browser {
  open(url: string): Promise<void>
  reload(): Promise<void>
  /** Runs a function in the page. It sees its arguments and the page only. */
  run<Input extends readonly unknown[], Output>(
    work: (...input: Input) => Output,
    ...input: Input
  ): Promise<Awaited<Output>>
  tap(find: string): Promise<void>
  type(find: string, text: string): Promise<void>
}

export class WebDriver implements Browser {
  readonly #session: string

  private constructor(session: string) {
    this.#session = session
  }

  static async start(
    address: string,
    capabilities: Readonly<Record<string, unknown>>,
  ): Promise<WebDriver> {
    const session = (await send('POST', `${address}/session`, {
      capabilities: { alwaysMatch: capabilities },
    })) as Session
    const url = `${address}/session/${session.sessionId}`
    await send('POST', `${url}/timeouts`, { script: SCRIPT_LIMIT })
    return new WebDriver(url)
  }

  async windows(): Promise<readonly string[]> {
    const handles = await send('GET', `${this.#session}/window/handles`)
    return handles as readonly string[]
  }

  async show(handle: string): Promise<void> {
    await send('POST', `${this.#session}/window`, { handle })
  }

  async open(url: string): Promise<void> {
    await send('POST', `${this.#session}/url`, { url })
  }

  async reload(): Promise<void> {
    await send('POST', `${this.#session}/refresh`, {})
  }

  async run<Input extends readonly unknown[], Output>(
    work: (...input: Input) => Output,
    ...input: Input
  ): Promise<Awaited<Output>> {
    return (await send('POST', `${this.#session}/execute/sync`, {
      script: `return (${work.toString()})(...arguments)`,
      args: input,
    })) as Awaited<Output>
  }

  /**
   * Taps as a finger does. The driver refuses when the page has no such control,
   * or when something lies on top. A person waits then, and so does this.
   */
  async tap(find: string): Promise<void> {
    const end = Date.now() + TAP_LIMIT
    for (;;) {
      try {
        await send('POST', `${await this.#element(find)}/click`, {})
        return
      } catch (error) {
        if (Date.now() > end)
          throw new Error(`No tap on ${find}. ${String(error)}`)
        await wait(100)
      }
    }
  }

  async type(find: string, text: string): Promise<void> {
    const field = await this.#element(find)
    await send('POST', `${field}/clear`, {})
    await send('POST', `${field}/value`, { text })
  }

  async #element(xpath: string): Promise<string> {
    const found = (await send('POST', `${this.#session}/element`, {
      using: 'xpath',
      value: xpath,
    })) as Record<string, string>
    return `${this.#session}/element/${found[ELEMENT]}`
  }
}

async function send(
  method: string,
  url: string,
  body?: unknown,
): Promise<unknown> {
  const answer = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(COMMAND_LIMIT),
  })
  const { value } = (await answer.json()) as { value: unknown }
  if (answer.ok) return value
  const fault = value as DriverFault
  throw new Error(`${fault.error ?? answer.status}: ${fault.message ?? ''}`)
}
