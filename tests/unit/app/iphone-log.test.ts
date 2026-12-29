// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('node:child_process', () => ({
  execFileSync: vi.fn(),
}))
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
}))
vi.mock('../../../capacitor.config', () => ({
  default: { appId: 'app.tabiki.test' },
}))

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetModules()
})

it.each(['TabikiLinks', 'Tabiki'])(
  'keeps only the current regular walk in fault reports on %s',
  async (name) => {
    vi.stubEnv('TABIKI_LINK_TEST', name === 'TabikiLinks' ? '1' : '')
    vi.useFakeTimers()
    const { PHONE, simctl } = await import('@test/app/iphone-phone')
    vi.advanceTimersByTime(23_500)
    const run = vi.mocked(execFileSync)
    run.mockImplementationOnce(() => {
      throw Object.assign(new Error(), { code: 'ETIMEDOUT' })
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit')
    })
    expect(() => simctl('list')).toThrow('exit')
    expect(PHONE).toBe(name)
    if (name === 'TabikiLinks') expect(run).toHaveBeenCalledTimes(1)
    else {
      expect(run).toHaveBeenCalledTimes(2)
      expect(run.mock.calls[1][1]).toEqual(
        expect.arrayContaining(['Tabiki', 'show', '--last', '23s']),
      )
    }
  },
)
