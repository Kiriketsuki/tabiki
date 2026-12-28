import { lookup, Resolver } from 'node:dns/promises'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createServer, request as ask } from 'node:https'
import type { SafariTab } from './safari-tab.ts'
import type { Site } from './site.ts'

/**
 * The live site at its real address. The test computer stands in its way: it
 * passes on each real file, adds the script of the test to the pages, and refuses
 * everything when the signal is gone. The hosts file and a test certificate on the
 * virtual phone lead to this relay. Only the test computer knows them.
 */
export async function relayedSite(
  address: string,
  tab: SafariTab,
): Promise<Site> {
  const { hostname } = new URL(address)
  const near = await lookup(hostname)
  if (near.address !== '127.0.0.1') throw new Error('The hosts file is old.')
  // This asks a name server, so that the hosts file has no say.
  const resolver = new Resolver()
  resolver.setServers(['1.1.1.1', '8.8.8.8'])
  const [far] = await resolver.resolve4(hostname)
  let isCut = false
  const server = createServer(
    {
      key: readFileSync(process.env['RELAY_KEY'] ?? ''),
      cert: readFileSync(process.env['RELAY_CERT'] ?? ''),
    },
    (request, response) => {
      if (tab.take(request, response)) return
      if (isCut) response.destroy()
      else passOn(request, response, far, hostname, tab.tag)
    },
  )
  return {
    address,
    async open() {
      isCut = false
      if (server.listening) return
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        // macOS gives port 443 to everybody who listens on all addresses.
        server.listen(443, resolve)
      })
    },
    close() {
      isCut = true
    },
  }
}

/** The pages of the app. A font map also comes as text/html, and stays as it is. */
function isPage(path: string): boolean {
  return path === '/index.html' || !/\.[a-z0-9]+$/i.test(path)
}

function passOn(
  request: IncomingMessage,
  response: ServerResponse,
  far: string,
  hostname: string,
  tag: string,
): void {
  const url = request.url ?? '/'
  const { pathname } = new URL(url, `https://${hostname}`)
  const changes = isPage(pathname)
  const headers = { ...request.headers, host: hostname }
  if (changes) headers['accept-encoding'] = 'identity'
  const next = ask(
    {
      host: far,
      servername: hostname,
      path: url,
      method: request.method,
      headers,
    },
    (answer) => {
      if (!changes || answer.statusCode !== 200) {
        response.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(response)
        return
      }
      const parts: Buffer[] = []
      answer.on('data', (part: Buffer) => parts.push(part))
      answer.on('end', () => {
        const page = Buffer.concat(parts).toString()
        // These three describe the page before the change.
        const old = new Set(['content-length', 'etag', 'transfer-encoding'])
        const kept = Object.fromEntries(
          Object.entries(answer.headers).filter(([name]) => !old.has(name)),
        )
        response.writeHead(200, kept)
        response.end(page.replace('</head>', `${tag}</head>`))
      })
    },
  )
  next.on('error', () => response.destroy())
  request.pipe(next)
}
