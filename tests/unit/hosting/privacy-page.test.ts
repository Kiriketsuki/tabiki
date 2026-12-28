// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string): string =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')

/** The name on the page for each server that the live site can ask. */
const NAMES: Readonly<Record<string, string>> = {
  'tiles.openfreemap.org': 'OpenFreeMap',
  'overpass-api.de': 'Overpass',
  'api.frankfurter.dev': 'Frankfurter',
  'firestore.googleapis.com': 'Google Firebase',
  'identitytoolkit.googleapis.com': 'Google Firebase',
  'securetoken.googleapis.com': 'Google Firebase',
}

/** The app asks these only with a key, and the live site has none. */
const KEYS: Readonly<Record<string, string>> = {
  'api.openrouteservice.org': 'VITE_ORS_API_KEY',
  'api.foursquare.com': 'VITE_FSQ_API_KEY',
  'graph.mapillary.com': 'VITE_MAPILLARY_TOKEN',
}

describe('the privacy page', () => {
  const page = read('public/privacy.html')
  const [, addresses = ''] =
    /connect-src ([^;]+);/.exec(read('firebase.json')) ?? []
  const hosts = addresses
    .split(' ')
    .filter((address) => address.startsWith('https://'))
    .map((address) => new URL(address).host)

  it('names each server that the live site can ask', () => {
    expect(hosts.length).toBeGreaterThan(5)
    const publish = read('.github/workflows/publish.yml')
    for (const host of hosts) {
      if (host in KEYS) expect(publish).not.toContain(KEYS[host])
      else expect(page, host).toContain(NAMES[host] ?? `a name for ${host}`)
    }
    // This server also learns places, and the page does not name it yet.
    expect(publish).not.toContain('VITE_WALK_SERVER')
  })

  it('needs no script and loads nothing from another server', () => {
    expect(page).not.toMatch(/<script|<iframe|<img|@import/)
    const loaded = [
      ...page.matchAll(/(?:src=|url\(|<link[^>]*href=)["'(]*([^"')]+)/g),
    ]
    expect(loaded.length).toBeGreaterThan(0)
    for (const [, address] of loaded) expect(address).toMatch(/^\//)
  })

  it('uses the colours of the app', () => {
    const colours = read('src/styles/paper.css')
    const [, own = ''] = /<style>([^]*)<\/style>/.exec(page) ?? []
    const used = own.match(/#[0-9a-f]{6}/g) ?? []
    expect(used).toHaveLength(10)
    for (const colour of used) expect(colours).toContain(colour)
  })
})
