/** A small WebDriver client. geckodriver and safaridriver speak the same protocol. */

interface Session {
  readonly sessionId: string
  readonly capabilities: Readonly<Record<string, unknown>>
}

interface DriverFault {
  readonly error?: string
  readonly message?: string
}

const COMMAND_LIMIT = 120_000

export class WebDriver {
  readonly #session: string
  readonly capabilities: Session['capabilities']

  private constructor(session: string, capabilities: Session['capabilities']) {
    this.#session = session
    this.capabilities = capabilities
  }

  static async start(
    address: string,
    capabilities: Session['capabilities'],
  ): Promise<WebDriver> {
    const session = (await send('POST', `${address}/session`, {
      capabilities: { alwaysMatch: capabilities },
    })) as Session
    return new WebDriver(
      `${address}/session/${session.sessionId}`,
      session.capabilities,
    )
  }

  async open(url: string): Promise<void> {
    await send('POST', `${this.#session}/url`, { url })
  }

  async reload(): Promise<void> {
    await send('POST', `${this.#session}/refresh`, {})
  }

  /** Runs the body of a function in the page. The body can return a promise. */
  async run(script: string, ...args: readonly unknown[]): Promise<unknown> {
    return send('POST', `${this.#session}/execute/sync`, { script, args })
  }

  async end(): Promise<void> {
    await send('DELETE', this.#session)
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
