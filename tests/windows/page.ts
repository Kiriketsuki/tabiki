import { createServer } from 'node:http'

export const PORT = 4200
export const ADDRESS = `http://localhost:${PORT}`
const LIMIT = 120_000

/** Runs in the page of each window. It must not use anything from outside. */
async function ask(): Promise<void> {
  const wanted = new URLSearchParams(location.search)
  const attempt = async (work: () => unknown): Promise<unknown> => {
    try {
      return (await work()) ?? 'nothing'
    } catch (error) {
      return `error: ${String(error)}`
    }
  }
  const answerOf = <Value>(request: IDBRequest<Value>) =>
    new Promise<Value>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(new Error(String(request.error)))
    })
  const entries = async (mode: IDBTransactionMode) => {
    const opening = indexedDB.open('windows', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('entries')
    const database = await answerOf(opening)
    return database.transaction('entries', mode).objectStore('entries')
  }
  if (wanted.has('save')) {
    await attempt(() => localStorage.setItem('saved', 'by the browser'))
    await attempt(async () =>
      answerOf((await entries('readwrite')).put('by the browser', 'saved')),
    )
  }
  const { standalone } = navigator as Navigator & { standalone?: boolean }
  const kindOf = (value: unknown) =>
    value === undefined || value === null ? String(value) : typeof value
  const facts = {
    window: wanted.get('window'),
    userAgent: navigator.userAgent,
    isSecureContext,
    'navigator.serviceWorker': kindOf(
      (navigator as { serviceWorker?: unknown }).serviceWorker,
    ),
    "'serviceWorker' in navigator": 'serviceWorker' in navigator,
    'registers a service worker': await attempt(async () => {
      await navigator.serviceWorker.register('/worker.js')
      return 'yes'
    }),
    'navigator.standalone': String(standalone),
    'display-mode: standalone': matchMedia('(display-mode: standalone)')
      .matches,
    localStorage: await attempt(() => localStorage.getItem('saved')),
    IndexedDB: await attempt(async () =>
      answerOf((await entries('readonly')).get('saved')),
    ),
  }
  document.body.innerText = Object.entries(facts)
    .map(([name, value]) => `${name}: ${String(value)}`)
    .join('\n\n')
  await fetch('/facts', { method: 'POST', body: JSON.stringify(facts) })
}

export type Facts = Readonly<Record<string, unknown>>

/** Each window opens the page once, and the page sends its facts. */
export class Asker {
  #onFacts: ((facts: Facts) => void) | undefined
  readonly #server = createServer((request, response) => {
    if (request.method === 'POST') {
      const parts: Buffer[] = []
      request.on('data', (part: Buffer) => parts.push(part))
      request.on('end', () => {
        response.writeHead(204).end()
        this.#onFacts?.(JSON.parse(Buffer.concat(parts).toString()) as Facts)
      })
    } else if (request.url === '/worker.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' })
      response.end('')
    } else {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      response.end(
        `<!doctype html><title>Window</title><meta name="viewport" content="width=device-width"><body style="font:16px sans-serif;overflow-wrap:anywhere;padding:16px"><script>(${ask.toString()})()</script>`,
      )
    }
  })

  async open(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.#server.listen(PORT, '127.0.0.1', resolve),
    )
  }

  /** Opens the window and waits for the facts of exactly this window. */
  async facts(
    window: string,
    start: (address: string) => Promise<void> | void,
    options = '',
  ): Promise<Facts> {
    const found = new Promise<Facts>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${window} sends no facts.`)),
        LIMIT,
      )
      this.#onFacts = (facts) => {
        if (facts['window'] !== window) return
        clearTimeout(timer)
        resolve(facts)
      }
    })
    found.catch(() => undefined)
    await start(`${ADDRESS}/?window=${window}${options}`)
    return found
  }
}

export function tableOf(title: string, all: readonly Facts[]): string {
  const names = [...new Set(all.flatMap((facts) => Object.keys(facts)))]
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`
  return [
    `## ${title}`,
    '',
    line(['', ...all.map((facts) => String(facts['window']))]),
    line(['---', ...all.map(() => '---')]),
    ...names
      .filter((name) => name !== 'window')
      .map((name) => line([name, ...all.map((facts) => String(facts[name]))])),
    '',
  ].join('\n')
}
