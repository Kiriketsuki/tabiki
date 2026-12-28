import { readFileSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { SafariTab } from './safari-tab.ts'

/** The place where the phone finds Tabiki. */
export interface Site {
  readonly address: string
  open(): Promise<void>
  close(): void
}

const PORT = 4173
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
}
/** Firebase compresses a file of an unknown type and calls it text/html. */
const UNKNOWN = 'text/html; charset=UTF-8'

interface HeaderRule {
  readonly source: string
  readonly headers: readonly { readonly key: string; readonly value: string }[]
}

function headersOf(folder: string, path: string): Record<string, string> {
  const { hosting } = JSON.parse(
    readFileSync(join(folder, 'firebase.json'), 'utf8'),
  ) as {
    hosting: { headers: readonly HeaderRule[] }
  }
  return Object.fromEntries(
    hosting.headers
      .filter(({ source }) => source === '**' || path.startsWith('/assets/'))
      .flatMap(({ headers }) => headers.map(({ key, value }) => [key, value])),
  )
}

function read(folder: string, path: string): Buffer | undefined {
  try {
    return readFileSync(join(folder, 'dist', normalize(path)))
  } catch {
    return undefined
  }
}

/** The live site. Only the phone itself can lose the way to it. */
export function liveSite(address: string): Site {
  return { address, open: () => Promise.resolve(), close: () => undefined }
}

interface SiteOptions {
  readonly port?: number
  readonly tab?: SafariTab
}

/** A built app on this computer, with the headers and the habits of Firebase. */
export function builtSite(
  folder: string,
  { port = PORT, tab }: SiteOptions = {},
): Site {
  let server: Server | undefined
  let isCut = false
  return {
    address: `http://localhost:${port}`,
    async open() {
      isCut = false
      if (server) return
      const next = createServer((request, response) => {
        if (tab?.take(request, response)) return
        const { pathname } = new URL(request.url ?? '/', 'http://localhost')
        if (isCut) response.destroy()
        else answer(folder, pathname, response, tab?.tag)
      })
      await new Promise<void>((resolve, reject) => {
        next.once('error', reject)
        next.listen(port, '127.0.0.1', resolve)
      })
      server = next
    },
    close() {
      isCut = true
      // The tab still gets its work. It is a person in this test, not a signal.
      if (tab) return
      server?.close()
      server?.closeAllConnections()
      server = undefined
    },
  }
}

function answer(
  folder: string,
  path: string,
  response: ServerResponse,
  tag?: string,
): void {
  const file = path === '/' ? undefined : read(folder, path)
  const page = path.startsWith('/assets/') ? undefined : '/index.html'
  const found = file ?? (page && read(folder, page))
  const isPage = !file || path === '/index.html'
  const body =
    tag && found && isPage
      ? found.toString().replace('</head>', `${tag}</head>`)
      : found
  if (!body) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, {
    ...headersOf(folder, path),
    'Content-Type': file ? (TYPES[extname(path)] ?? UNKNOWN) : TYPES['.html'],
    'Content-Encoding': 'gzip',
  })
  response.end(gzipSync(body))
}
