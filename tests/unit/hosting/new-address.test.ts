// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { createServer } from 'vite'

const PAGE = '<!doctype html><html><head></head><body></body></html>'

/** The page as the build makes it with this value of the variable. */
async function pageWith(address: string): Promise<string> {
  vi.stubEnv('VITE_NEW_ADDRESS', address)
  const server = await createServer({
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    logLevel: 'silent',
  })
  try {
    return await server.transformIndexHtml('/', PAGE)
  } finally {
    await server.close()
  }
}

afterEach(() => vi.unstubAllEnvs())

it('writes the new address into the page before the start script', async () => {
  expect(await pageWith('https://tabiki.app')).toContain(
    '<meta name="tabiki-new-address" content="https://tabiki.app">',
  )
})

it('leaves the page alone without a new address', async () => {
  expect(await pageWith('')).not.toContain('tabiki-new-address')
})

it.each(['https://tabiki.app/', 'http://tabiki.app', 'tabiki.app'])(
  'stops the build with the wrong form %s',
  async (address) => {
    await expect(pageWith(address)).rejects.toThrow()
  },
)
