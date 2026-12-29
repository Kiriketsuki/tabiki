import { afterEach, expect, it, vi } from 'vitest'
import { downloadBlob } from '@/shared/download'
import { canShareReport, shareReport, saveReport } from '@/app/report-file'

const phone = vi.hoisted(() => ({ shareReport: vi.fn() }))
vi.mock('@/domains/booking/services/phone-files', () => ({ tripFiles: phone }))
vi.mock('@/shared/download', () => ({ downloadBlob: vi.fn() }))

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it('uses the phone menu even when its web view cannot share files', async () => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  vi.stubGlobal('navigator', {})
  expect(canShareReport()).toBe(true)
  expect(phone.shareReport).not.toHaveBeenCalled()
  await shareReport('What happened?\nThe map stayed blank.')
  expect(phone.shareReport).toHaveBeenCalledExactlyOnceWith({
    text: 'What happened?\nThe map stayed blank.',
  })
  expect(downloadBlob).not.toHaveBeenCalled()
})

it('offers to save when a browser has no file menu, including a broken one', () => {
  for (const canShare of [
    undefined,
    () => false,
    () => {
      throw new Error()
    },
  ]) {
    vi.stubGlobal('navigator', { canShare, share: vi.fn() })
    expect(canShareReport()).toBe(false)
  }
  expect(downloadBlob).not.toHaveBeenCalled()
  saveReport('Check')
  expect(downloadBlob).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ type: 'text/plain', size: 5 }),
    'tabiki-report.txt',
  )
})

it('lets a person choose what to do after a failure and never saves on cancel', async () => {
  const share = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('Cancel', 'AbortError'))
    .mockRejectedValueOnce(new Error('Stopped'))
  vi.stubGlobal('navigator', { canShare: () => true, share })
  expect(canShareReport()).toBe(true)
  await expect(shareReport('Report')).resolves.toBeUndefined()
  await expect(shareReport('Report')).rejects.toThrow('Stopped')
  expect(downloadBlob).not.toHaveBeenCalled()
})
