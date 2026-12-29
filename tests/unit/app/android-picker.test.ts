// @vitest-environment node
import type { AndroidDevice } from '@playwright/test'
import { expect, it, vi } from 'vitest'
import { adb, APP } from '@test/app/android-phone'
import {
  cancelDocument,
  chooseDownloads,
  openDocument,
  saveDocument,
} from '@test/app/android-picker'

vi.mock('@test/app/android-phone', () => ({
  APP: 'app.tabiki.test',
  adb: vi.fn(),
  START_LIMIT: 1000,
}))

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
    expect.objectContaining({ desc: /Show roots|Open navigation drawer/ }),
    { timeout: 1000 },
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

it('taps Save once and waits for Tabiki to return', async () => {
  const { phone, tap, wait } = picker()
  await saveDocument(phone)
  expect(tap).toHaveBeenCalledOnce()
  expect(wait).toHaveBeenCalledWith({ pkg: APP }, { timeout: 1000 })
})

it('leaves the app alone after Back closes Files', async () => {
  const { phone, wait } = picker()
  vi.mocked(adb).mockClear()
  await cancelDocument(phone)
  expect(adb).toHaveBeenCalledOnce()
  expect(wait).toHaveBeenCalledWith({ pkg: APP }, { timeout: 3000 })
})

it('presses Back again only when Files still has the screen', async () => {
  const { phone, wait } = picker()
  vi.mocked(adb).mockClear()
  wait.mockRejectedValueOnce(timeout)
  await cancelDocument(phone)
  expect(adb).toHaveBeenCalledTimes(2)
  expect(wait.mock.calls.map(([row]) => row.pkg)).toEqual([
    APP,
    /.*documentsui/,
    APP,
  ])
  expect(wait.mock.calls[1][0]).toEqual({ pkg: /.*documentsui/ })
})

it('waits for a slow return when Files has already closed', async () => {
  const { phone, wait } = picker()
  vi.mocked(adb).mockClear()
  wait.mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout)
  await cancelDocument(phone)
  expect(adb).toHaveBeenCalledOnce()
  expect(wait).toHaveBeenLastCalledWith({ pkg: APP }, { timeout: 1000 })
})

it('never sends a second Back when the connection fails', async () => {
  const { phone, wait } = picker()
  vi.mocked(adb).mockClear()
  const fault = new Error('Device is closed')
  wait.mockRejectedValueOnce(fault)
  await expect(cancelDocument(phone)).rejects.toBe(fault)
  expect(adb).toHaveBeenCalledOnce()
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
    undefined,
  ])
  expect(wait.mock.calls.at(-1)?.[0]).toMatchObject({
    desc: /Show roots|Open navigation drawer/,
  })
  expect(tap).toHaveBeenCalledTimes(3)
})

const sampleFolder = 'TabikiFiles'
const sample = { pkg: /.*documentsui/, text: 'trip.trkip' }

it('opens the sample folder by its visible name before the loose trip', async () => {
  const { phone, tap, wait } = picker()
  wait.mockRejectedValueOnce(timeout)
  const picture = vi.fn().mockResolvedValue(undefined)
  await openDocument(phone, sampleFolder, sample.text, picture)
  expect(wait.mock.calls[0][0]).toEqual(sample)
  expect(wait.mock.calls[1][0]).toEqual({ pkg: sample.pkg, text: sampleFolder })
  expect(tap.mock.calls.map(([row]) => row)).toEqual([
    { pkg: sample.pkg, text: sampleFolder },
    { ...sample, enabled: true },
  ])
  expect(picture).toHaveBeenCalledOnce()
  expect(picture.mock.invocationCallOrder[0]).toBeLessThan(
    tap.mock.invocationCallOrder[1],
  )
  expect(wait).toHaveBeenLastCalledWith({ pkg: APP }, { timeout: 1000 })
})

it('opens the file once when Files remembers the sample folder', async () => {
  const { phone, tap } = picker()
  await openDocument(phone, sampleFolder, 'ticket.pdf', async () => {})
  expect(tap).toHaveBeenCalledOnce()
  expect(tap).toHaveBeenCalledWith(
    { pkg: sample.pkg, text: 'ticket.pdf', enabled: true },
    { timeout: 1000 },
  )
})

it('takes a picture and refuses a disabled trip before any tap', async () => {
  const { phone, tap, wait } = picker()
  wait.mockResolvedValueOnce(undefined).mockRejectedValueOnce(timeout)
  const picture = vi.fn().mockResolvedValue(undefined)
  await expect(
    openDocument(phone, sampleFolder, sample.text, picture),
  ).rejects.toThrow('Android Files disabled trip.trkip')
  expect(wait.mock.calls[1][0]).toEqual({ ...sample, enabled: true })
  expect(picture).toHaveBeenCalledOnce()
  expect(tap).not.toHaveBeenCalled()
})

it('uses Open from when Files starts outside Downloads', async () => {
  const { phone, tap, wait } = picker()
  wait
    .mockRejectedValueOnce(timeout)
    .mockRejectedValueOnce(timeout)
    .mockRejectedValueOnce(timeout)
  await openDocument(phone, sampleFolder, 'week.zip', async () => {})
  expect(wait).toHaveBeenCalledWith(
    { pkg: sample.pkg, text: 'Open from' },
    { timeout: 1000 },
  )
  expect(tap.mock.calls.map(([row]) => row.text)).toEqual([
    undefined,
    'Downloads',
    sampleFolder,
    'week.zip',
  ])
})
