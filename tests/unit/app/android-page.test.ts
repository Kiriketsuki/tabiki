// @vitest-environment node
import { execFileSync } from 'node:child_process'
import type { AndroidDevice } from '@playwright/test'
import { afterEach, expect, it, vi } from 'vitest'
import { currentPage } from '@test/app/android-phone'

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))
vi.mock('@playwright/test', () => ({
  _android: {},
  expect: { configure: () => expect },
}))

afterEach(() => {
  vi.restoreAllMocks()
})

it('keeps the first view that belongs to the running app after a restart', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const answers = ['91', '', '93', '94']
  vi.mocked(execFileSync).mockImplementation(() => answers.shift() ?? '')
  const page = { setDefaultTimeout: vi.fn() }
  const view = { pid: (): number => 94, page: () => page }
  // Android can still list an old page and have no number for the new process.
  const webViews = vi.fn(() => [view, { pid: (): number => 91 }])
  webViews.mockReturnValueOnce([])
  const phone = { webViews } as unknown as AndroidDevice
  await expect(currentPage(phone)).resolves.toBe(page)
  expect(answers).toHaveLength(0)
  expect(webViews).toHaveBeenCalledTimes(3)
  expect(warn).toHaveBeenCalledTimes(2)
})
