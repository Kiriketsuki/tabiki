import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { gzipSync } from 'node:zlib'

/** A built app on this computer, with the headers and the habits of Firebase. */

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

function headersOf(path: string): Record<string, string> {
  const { hosting } = JSON.parse(readFileSync('firebase.json', 'utf8')) as {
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
    return readFileSync(join(folder, normalize(path)))
  } catch {
    return undefined
  }
}

export async function serve(folder: string): Promise<[string, Server]> {
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname
    const file = path === '/' ? undefined : read(folder, path)
    const body =
      file ??
      (path.startsWith('/assets/') ? undefined : read(folder, '/index.html'))
    if (!body) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, {
      ...headersOf(path),
      'Content-Type': file ? (TYPES[extname(path)] ?? UNKNOWN) : TYPES['.html'],
      'Content-Encoding': 'gzip',
    })
    response.end(gzipSync(body))
  })
  await new Promise<void>((resolve) =>
    server.listen(PORT, '127.0.0.1', resolve),
  )
  return [`http://localhost:${PORT}`, server]
}
