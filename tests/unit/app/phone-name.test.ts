import { afterEach, expect, it, vi } from 'vitest'

async function nameFor(kind?: string) {
  vi.stubEnv('TABIKI_APP', kind)
  vi.resetModules()
  return (await import('../../../capacitor.config')).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('keeps the name and trips of Tabiki Test by default', async () => {
  const original = { appId: 'app.tabiki.test', appName: 'Tabiki Test' }
  expect(await nameFor()).toMatchObject(original)
  expect(await nameFor('test')).toMatchObject(original)
})

it('uses the store name only on request', async () => {
  expect(await nameFor('store')).toMatchObject({
    appId: 'app.tabiki',
    appName: 'Tabiki',
  })
  await expect(nameFor('stroe')).rejects.toThrow('TABIKI_APP')
})
