import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { AndroidDevice, Page } from '@playwright/test'
import { unpackBackup } from '../../src/domains/trip-data/adapters/backup-archive'
import { APP, adb, currentPage, expect } from './android-phone'
import {
  cancelDocument,
  chooseDownloads,
  newDocument,
  saveDocument,
} from './android-picker'
import { takePicture } from './android-windows'

const DOWNLOADS = '/sdcard/Download'
const CACHE = `/data/data/${APP}/cache`
const COPIES = CACHE + '/tabiki-exports'
const ALL = /^tabiki-\d{4}-\d\d-\d\d\.zip$/
const ONE = /^tabiki-trip-\d{4}-\d\d-\d\d\.zip$/
const TRIP = '/trips/portugal-sample'
const list = () => adb('ls', '-1', DOWNLOADS).trim().split(/\r?\n/).sort()
const bytes = (...args: string[]) =>
  execFileSync('adb', ['exec-out', ...args], { maxBuffer: 20_000_000 })
const clean = () => !adb('su', '0', 'ls', CACHE).includes('tabiki-exports')
const last = (page: Page) =>
  page.evaluate(() => [
    localStorage.getItem('tabiki.lastBackup'),
    localStorage.getItem('tabiki.lastBackupTrips'),
  ])

async function checkZip(data: Buffer, ticket: Buffer) {
  // This also checks the hashes and every record, as a restore would.
  const { trips, attachments, leftOut } = await unpackBackup(
    new Uint8Array(data),
  )
  expect(leftOut).toEqual({ trips: [], files: [] })
  expect(trips.map((t) => t.trip.id)).toEqual(['portugal-sample'])
  const trip = trips[0]
  expect(trip.days).toHaveLength(7)
  expect(trip.items).toHaveLength(40)
  expect(trip.bookings).toHaveLength(3)
  expect(trip.booking_attachments).toHaveLength(1)
  expect(attachments.get(trip.booking_attachments[0].file_path)).toEqual(
    new Uint8Array(ticket),
  )
  return trips
}

/** The walk has imported the sample and added exactly one Japanese ticket. */
export async function checkSaves(
  phone: AndroidDevice,
  first: Page,
  ticketName: string,
) {
  const ticket = readFileSync('tests/fixtures/' + ticketName)
  const control = 'tabiki-save-control.txt'
  adb('touch', DOWNLOADS + '/' + control)
  const before = list()
  expect(before).toContain(control)
  await first.goto(new URL('/settings', first.url()).href)
  await first.getByRole('button', { name: 'Back up everything' }).click()
  await newDocument(phone, ALL)
  await chooseDownloads(phone)
  await newDocument(phone, ALL)
  // Android can stop the app behind Files. The new process has no original call.
  await expect
    .poll(() => {
      adb('am', 'kill', APP)
      return adb(`pidof ${APP} || true`).trim()
    })
    .toBe('')
  await saveDocument(phone)
  const page = await currentPage(phone)
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible()
  await expect.poll(list).toEqual(before)
  await expect.poll(clean).toBe(true)
  expect(await last(page)).toEqual([null, null])
  console.log('OK  No empty file and no new date after Android stopped the app')

  async function save(button: string, suggested: RegExp, label: string) {
    const start = list()
    const tap = () =>
      page.getByRole('button', { name: button, exact: true }).click()
    await tap()
    await newDocument(phone, suggested)
    await chooseDownloads(phone)
    await newDocument(phone, suggested)
    await takePicture(phone, 'app-check/save-' + label + '.png')
    const id = adb('su', '0', 'ls', '-1', COPIES).trim()
    expect(id).toMatch(/^[a-f0-9-]{36}$/)
    const privateCopy = bytes('su', '0', 'cat', COPIES + '/' + id + '/file')
    await saveDocument(phone)
    await expect(
      page.getByText(/You saved the (backup|file) in the folder you chose\./),
    ).toBeVisible()
    await expect.poll(clean).toBe(true)
    const added = list().filter((name) => !start.includes(name))
    expect(added).toHaveLength(1)
    expect(added[0]).toMatch(suggested)
    const data = bytes('cat', DOWNLOADS + '/' + added[0])
    expect(data.equals(privateCopy)).toBe(true)
    const date = await last(page)
    const saved = list()
    await tap()
    await newDocument(phone, suggested)
    await cancelDocument(phone)
    await expect(page.getByText(/No (backup|file) was saved\./)).toBeVisible()
    await expect.poll(clean).toBe(true)
    expect(await last(page)).toEqual(date)
    expect(list()).toEqual(saved)
    return data
  }

  await page.getByRole('link', { name: 'Settings' }).click()
  const all = await checkZip(
    await save('Back up everything', ALL, 'all'),
    ticket,
  )
  const date = await last(page)
  expect(Number(date[0])).toBeGreaterThan(0)
  expect(date[1]).toContain('portugal-sample')
  console.log(
    'OK  Back up everything saved the complete ZIP. Cancel kept the date.',
  )

  await page.goto(new URL(TRIP, page.url()).href)
  await page.locator('.trip-detail__banner--tappable').click()
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click()
  expect(
    await checkZip(await save('Back up first', ONE, 'one'), ticket),
  ).toEqual(all)
  await expect(page.getByRole('button', { name: 'Keep trip' })).toBeEnabled()
  await expect(
    page.getByRole('button', { name: 'Delete trip', exact: true }),
  ).toBeEnabled()
  await page.getByRole('button', { name: 'Keep trip' }).click()
  expect(await last(page)).toEqual(date)
  console.log('OK  Back up first saved the same trip and kept it after cancel')

  await page.goto(
    new URL(TRIP + '/bookings/sample-flight-out', page.url()).href,
  )
  await page.getByRole('button', { name: 'Open ' + ticketName }).click()
  const pdf = await save(
    'Download ' + ticketName,
    /^UniJIS-UTF16-H\.pdf$/,
    'ticket',
  )
  expect(pdf.equals(ticket)).toBe(true)
  expect(await last(page)).toEqual(date)
  console.log(
    'OK  Download saved every byte of the ticket. Cancel made no second file.',
  )
}
