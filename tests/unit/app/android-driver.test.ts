// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { closeWithDriver } from '@test/app/android-driver'

it('ends only the test driver while the phone is still connected', async () => {
  const shell = vi.fn().mockResolvedValue(Buffer.alloc(0))
  const close = vi.fn().mockResolvedValue(undefined)
  await closeWithDriver({ shell, close })
  expect(shell).toHaveBeenCalledExactlyOnceWith(
    'am force-stop com.microsoft.playwright.androiddriver',
  )
  expect(close).toHaveBeenCalledOnce()
  expect(shell).toHaveBeenCalledBefore(close)
})

it('still closes the connection and reports a failure to end the driver', async () => {
  const fault = new Error('Phone disconnected')
  const shell = vi.fn().mockRejectedValue(fault)
  const close = vi.fn().mockResolvedValue(undefined)
  await expect(closeWithDriver({ shell, close })).rejects.toBe(fault)
  expect(close).toHaveBeenCalledOnce()
})
