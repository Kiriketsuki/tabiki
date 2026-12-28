import { createServer, type RequestListener } from 'node:http'
import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.html': 'text/html',
  '.webmanifest': 'application/manifest+json',
}

/** The path of each file of a built site. */
export function filesOf(root: string): SiteFiles {
  const listing = new Map<string, string>()
  for (const file of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!file.isFile()) continue
    const path = join(file.parentPath, file.name)
    listing.set(path.slice(root.length).split(sep).join('/'), path)
  }
  return listing
}

export type SiteFiles = Map<string, string>

/**
 * A real server. Playwright cannot answer the requests of an offline worker in each
 * browser, so a test of its installation needs one.
 */
export class SiteServer {
  site: SiteFiles
  /** The server answers 404 for these files. */
  isMissing: (path: string) => boolean = () => false
  /**
   * The server drops each connection. Playwright cuts the signal of a page, but in
   * Firefox the offline worker still reaches the network.
   */
  isCut = false
  /** Each path that a browser asked for. */
  readonly asked: string[] = []
  origin = ''
  receiveTraces?: RequestListener
  readonly #server = createServer((request, response) => {
    if (this.isCut) {
      request.socket.destroy()
      return
    }
    const { pathname } = new URL(request.url!, 'http://127.0.0.1')
    if (pathname === '/v1/traces' && this.receiveTraces) {
      this.receiveTraces(request, response)
      return
    }
    this.asked.push(pathname)
    const file = this.isMissing(pathname)
      ? undefined
      : (this.site.get(pathname) ??
        (request.headers.accept?.includes('text/html')
          ? this.site.get('/index.html')
          : undefined))
    if (!file) {
      response.writeHead(404).end()
      return
    }
    const body = readFileSync(file)
    response.writeHead(200, {
      'Content-Length': body.length,
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    response.end(body)
  })

  constructor(site: SiteFiles) {
    this.site = site
  }

  async open(): Promise<void> {
    this.#server.listen(0, '127.0.0.1')
    await once(this.#server, 'listening')
    const address = this.#server.address()
    if (!address || typeof address === 'string')
      throw new Error('No test server')
    this.origin = `http://127.0.0.1:${address.port}`
  }

  close(): void {
    this.#server.close()
    this.#server.closeAllConnections()
  }
}
