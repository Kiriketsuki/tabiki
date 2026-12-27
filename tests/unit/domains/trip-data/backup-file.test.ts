import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  backupDue,
  lastBackup,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import { downloadZip } from '@/domains/trip-data/adapters/zip-adapter'
import { PHONES, resetPhone, setPhone } from '@test/helpers/phone-time'

vi.mock('@/domains/trip-data/adapters/zip-adapter', () => ({
  downloadZip: vi.fn(),
}))

beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.useRealTimers()
})

it('shares the ZIP file and reminds the planner after seven days', async () => {
  vi.useFakeTimers()
  const share = vi.fn()
  vi.stubGlobal('navigator', { canShare: () => true, share })
  expect(lastBackup()).toBeNull()
  expect(await saveBackup(new Uint8Array([0]))).toBe('shared')
  expect(share).toHaveBeenCalledWith({
    files: [
      expect.objectContaining({
        type: 'application/zip',
        name: expect.stringMatching(/\.zip$/),
      }),
    ],
  })
  expect(downloadZip).not.toHaveBeenCalled()
  expect(backupDue(lastBackup())).toBe(false)
  vi.advanceTimersByTime(7 * 86400000)
  expect(backupDue(lastBackup())).toBe(true)
})

it('leaves the reminder unchanged when the planner cancels sharing', async () => {
  vi.stubGlobal('navigator', {
    canShare: () => true,
    share: vi.fn().mockRejectedValue(new DOMException('Cancel', 'AbortError')),
  })
  expect(await saveBackup(new Uint8Array())).toBe('cancelled')
  expect(downloadZip).not.toHaveBeenCalled()
  expect(lastBackup()).toBeNull()
})

it('keeps the reminder when the phone cannot fit the shared backup', async () => {
  const full = new DOMException('No room', 'QuotaExceededError')
  vi.stubGlobal('navigator', {
    canShare: () => true,
    share: vi.fn().mockRejectedValue(full),
  })
  await expect(saveBackup(new Uint8Array())).rejects.toBe(full)
  expect(downloadZip).not.toHaveBeenCalled()
  expect(lastBackup()).toBeNull()
})

it('downloads the ZIP if sharing fails or is unavailable', async () => {
  vi.stubGlobal('navigator', {
    canShare: () => true,
    share: vi.fn().mockRejectedValue(new Error('Unavailable')),
  })
  expect(await saveBackup(new Uint8Array())).toBe('download')
  vi.stubGlobal('navigator', {})
  expect(await saveBackup(new Uint8Array())).toBe('download')
  expect(downloadZip).toHaveBeenCalledTimes(2)
  expect(lastBackup()).toBeTruthy()
})

it('does not reset the reminder for all trips after a single trip backup', async () => {
  vi.stubGlobal('navigator', {})
  expect(await saveBackup(new Uint8Array(), 'trip')).toBe('download')
  expect(lastBackup()).toBeNull()
})

it.each(PHONES)(
  'names the file after the date of the phone, $place',
  async (phone) => {
    setPhone(phone)
    vi.stubGlobal('navigator', {})
    try {
      await saveBackup(new Uint8Array())
      await saveBackup(new Uint8Array(), 'trip')
      expect(vi.mocked(downloadZip).mock.calls.map(([, name]) => name)).toEqual(
        [`tabiki-${phone.today}.zip`, `tabiki-trip-${phone.today}.zip`],
      )
    } finally {
      resetPhone()
    }
  },
)
