import { readFileSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { gzipSync } from 'node:zlib'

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

/** A built app on this computer, with the headers and the habits of Firebase. */
export function builtSite(folder: string): Site {
  let server: Server | undefined
  return {
    address: `http://localhost:${PORT}`,
    async open() {
      if (server) return
      const next = createServer((request, response) => {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost')
        answer(folder, pathname, response)
      })
      await new Promise<void>((resolve, reject) => {
        next.once('error', reject)
        next.listen(PORT, '127.0.0.1', resolve)
      })
      server = next
    },
    close() {
      server?.close()
      server?.closeAllConnections()
      server = undefined
    },
  }
}

function answer(folder: string, path: string, response: ServerResponse): void {
  const file = path === '/' ? undefined : read(folder, path)
  const page = path.startsWith('/assets/') ? undefined : '/index.html'
  const body = file ?? (page && read(folder, page))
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
