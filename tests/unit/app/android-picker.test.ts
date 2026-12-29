// @vitest-environment node
import type { AndroidDevice } from '@playwright/test'
import { expect, it, vi } from 'vitest'
import { chooseDownloads, saveDocument } from '@test/app/android-picker'

vi.mock('@test/app/android-phone', () => ({ START_LIMIT: 1000 }))

const stale = new Error(
  'androidDevice.tap: androidx.test.uiautomator.StaleObjectException',
)
const timeout = Object.assign(new Error('Timeout 2000ms exceeded'), {
  name: 'TimeoutError',
})

function picker() {
  const tap = vi.fn().mockResolvedValue(undefined)
  const wait = vi.fn().mockResolvedValue(undefined)
  const phone = { tap, wait } as unknown as AndroidDevice
  return { tap, wait, phone }
}

it('leaves the drawer closed when the picker already shows Downloads', async () => {
  const { phone, tap, wait } = picker()
  await chooseDownloads(phone)
  expect(wait).toHaveBeenCalledWith(
    expect.objectContaining({ text: 'Downloads' }),
    expect.anything(),
  )
  expect(tap).not.toHaveBeenCalled()
})

it('finds a fresh Downloads row only while the drawer stays open', async () => {
  const { phone, tap, wait } = picker()
  wait.mockRejectedValueOnce(timeout)
  tap.mockResolvedValueOnce(undefined).mockRejectedValueOnce(stale)
  await chooseDownloads(phone)
  expect(tap.mock.calls.map(([row]) => row.text)).toEqual([
    undefined,
    'Downloads',
    'Downloads',
  ])
  expect(wait).toHaveBeenLastCalledWith(
    expect.objectContaining({ text: 'Save to' }),
    expect.objectContaining({ state: 'gone' }),
  )
})

it('does not tap again if the drawer closed during a stale tap', async () => {
  const { phone, tap, wait } = picker()
  wait
    .mockRejectedValueOnce(timeout)
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(timeout)
  tap.mockResolvedValueOnce(undefined).mockRejectedValueOnce(stale)
  await chooseDownloads(phone)
  expect(tap).toHaveBeenCalledTimes(2)
})

it('propagates other failures and never repeats Save', async () => {
  const { phone, tap, wait } = picker()
  wait.mockRejectedValueOnce(timeout)
  const fault = new Error('Device is closed')
  tap.mockResolvedValueOnce(undefined).mockRejectedValueOnce(fault)
  await expect(chooseDownloads(phone)).rejects.toBe(fault)
  expect(tap).toHaveBeenCalledTimes(2)
  tap.mockClear().mockRejectedValueOnce(stale)
  await expect(saveDocument(phone)).rejects.toBe(stale)
  expect(tap).toHaveBeenCalledOnce()
})

it('uses the Open from drawer to choose a trip or a ticket', async () => {
  const { phone, tap, wait } = picker()
  wait.mockRejectedValueOnce(timeout)
  tap.mockResolvedValueOnce(undefined).mockRejectedValueOnce(stale)
  await chooseDownloads(phone, 'Open from')
  expect(wait.mock.calls.map(([row]) => row.text)).toEqual([
    'Downloads',
    'Open from',
    'Open from',
    'Open from',
  ])
  expect(tap).toHaveBeenCalledTimes(3)
})
