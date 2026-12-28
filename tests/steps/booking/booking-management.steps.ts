import { DataTable, Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { InMemorySqliteAdapter, type SeedData } from '@test/helpers/seeded-db'
import type { TrKipWorld } from '../support/world'

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  provider: 'Company',
  confirmation_code: 'Booking code',
  cost_amount: 'Price',
  cost_currency: 'Currency',
  notes: 'Notes',
  airline: 'Airline',
  flight_number: 'Flight number',
  departure_terminal: 'Departure terminal',
  arrival_terminal: 'Arrival terminal',
  seat: 'Seat',
  cabin_class: 'Class',
  property_name: 'Name of the hotel',
  room_type: 'Room type',
  address: 'Address',
  phone: 'Phone',
  venue: 'Place',
  time_slot: 'Entry time',
  ticket_count: 'Number of tickets',
  special_instructions: 'Good to know',
  restaurant_name: 'Name of the restaurant',
  party_size: 'Number of people',
  dietary_notes: 'Food wishes',
}

/** A date with a time is two fields: the date field and the time field. */
const DATE_AND_TIME_LABELS: Record<string, readonly [string, string]> = {
  check_in: ['Check-in', 'Check-in time'],
  check_out: ['Check-out', 'Check-out time'],
  departure_time: ['Departure', 'Departure time'],
  arrival_time: ['Arrival', 'Arrival time'],
  reservation_time: ['Date', 'Time'],
}

async function fillDateAndTime(
  world: TrKipWorld,
  [dateLabel, timeLabel]: readonly [string, string],
  value: string,
): Promise<void> {
  const [date, time] = value.split('T')
  const dateField = bookingFormControl(world, dateLabel)
  await dateField.fill(date)
  await dateField.press('Enter')
  if (!time) return
  const timeField = bookingFormControl(world, timeLabel)
  if ((await timeField.count()) === 0) {
    await world.page
      .getByRole('button', { name: `Add a time to ${dateLabel}` })
      .click()
  }
  await timeField.fill(time)
  await timeField.press('Tab')
}

function buildTripSeed(name: string, slug: string): SeedData {
  return {
    trips: [
      {
        id: slug,
        format_version: '1.0',
        name,
        start_date: '2026-04-01',
        end_date: '2026-04-04',
        home_currency: 'JPY',
        status: 'planning',
        body: '',
        extra_fields: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    days: [
      {
        id: 'day-1',
        trip_id: slug,
        format_version: '1.0',
        date: '2026-04-01',
        day_number: 1,
        title: 'Arrival',
        cities: '["Tokyo"]',
        body: '',
        extra_fields: null,
      },
      {
        id: 'day-2',
        trip_id: slug,
        format_version: '1.0',
        date: '2026-04-02',
        day_number: 2,
        title: 'Tokyo Stay',
        cities: '["Tokyo"]',
        body: '',
        extra_fields: null,
      },
      {
        id: 'day-3',
        trip_id: slug,
        format_version: '1.0',
        date: '2026-04-03',
        day_number: 3,
        title: 'Tokyo Stay',
        cities: '["Tokyo"]',
        body: '',
        extra_fields: null,
      },
    ],
    items: [
      {
        id: 'item-flight',
        day_id: 'day-1',
        type: 'transport',
        name: 'Fly to Tokyo',
        time_start: '08:30',
        time_end: null,
        duration: null,
        category: null,
        booked: 0,
        sort_order: 0,
        location_name: null,
        location_address: null,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
        cost_amount: null,
        cost_currency: null,
        extra_fields: null,
      },
      {
        id: 'item-stay-1',
        day_id: 'day-1',
        type: 'stay',
        name: 'Stay at Shinjuku - Day 1',
        time_start: '15:00',
        time_end: null,
        duration: null,
        category: null,
        booked: 0,
        sort_order: 1,
        location_name: null,
        location_address: null,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
        cost_amount: null,
        cost_currency: null,
        extra_fields: null,
      },
      {
        id: 'item-stay-2',
        day_id: 'day-2',
        type: 'stay',
        name: 'Stay at Shinjuku - Day 2',
        time_start: null,
        time_end: null,
        duration: null,
        category: null,
        booked: 0,
        sort_order: 0,
        location_name: null,
        location_address: null,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
        cost_amount: null,
        cost_currency: null,
        extra_fields: null,
      },
      {
        id: 'item-stay-3',
        day_id: 'day-3',
        type: 'stay',
        name: 'Stay at Shinjuku - Day 3',
        time_start: null,
        time_end: null,
        duration: null,
        category: null,
        booked: 0,
        sort_order: 0,
        location_name: null,
        location_address: null,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
        cost_amount: null,
        cost_currency: null,
        extra_fields: null,
      },
      {
        id: 'item-meal',
        day_id: 'day-2',
        type: 'meal',
        name: 'Dinner in Shibuya',
        time_start: '19:00',
        time_end: null,
        duration: null,
        category: null,
        booked: 0,
        sort_order: 1,
        location_name: null,
        location_address: null,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
        cost_amount: null,
        cost_currency: null,
        extra_fields: null,
      },
    ],
  }
}

function bookingCard(world: TrKipWorld, name: string) {
  // The name is the heading of the page. The ticket does not say it again.
  return world.page
    .locator('.booking-page')
    .filter({ has: world.page.getByRole('heading', { level: 1, name }) })
    .locator('[data-booking-id]')
}

function normalizeType(value: string): string {
  const normalized = value.toLowerCase()
  return normalized === 'other' ? 'generic' : normalized
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function bookingFormControl(world: TrKipWorld, label: string) {
  return world.page.getByLabel(label, { exact: true }).first()
}

async function fillBookingField(
  world: TrKipWorld,
  key: string,
  value: string,
): Promise<void> {
  if (key === 'type') {
    await bookingFormControl(world, 'Kind of booking').selectOption(
      normalizeType(value),
    )
    return
  }

  if (key === 'status') {
    await bookingFormControl(world, 'Status').selectOption(value.toLowerCase())
    return
  }

  const both = DATE_AND_TIME_LABELS[key]
  if (both) {
    await fillDateAndTime(world, both, value)
    return
  }

  const label = FIELD_LABELS[key]
  if (!label) {
    throw new Error(`Unknown booking field "${key}"`)
  }

  await bookingFormControl(world, label).fill(value)
}

async function ensureEditMode(world: TrKipWorld): Promise<void> {
  const editButton = world.page.getByRole('button', { name: 'Edit' })
  if (await editButton.isVisible().catch(() => false)) {
    await editButton.click()
  }
  await expect(
    world.page.getByRole('button', { name: 'Save booking' }),
  ).toBeVisible()
}

async function openTripDetail(world: TrKipWorld): Promise<void> {
  if (!world.tripSlug) {
    throw new Error('Trip slug is not set')
  }

  await world.goto(`/trips/${world.tripSlug}`)
  const expandAll = world.page.getByRole('button', { name: 'Open all days' })
  await expect(expandAll).toBeVisible()
  await expandAll.click()
}

async function attachmentPathFor(
  world: TrKipWorld,
  filename: string,
): Promise<string> {
  const tables = await world.readTables()
  const row = tables.booking_attachments.find(
    (attachment) => attachment['filename'] === filename,
  )

  if (!row || typeof row['file_path'] !== 'string') {
    throw new Error(`Attachment "${filename}" not found`)
  }

  world.attachmentPaths[filename] = row['file_path']
  return row['file_path']
}

async function indexedAttachmentSize(
  world: TrKipWorld,
  path: string,
): Promise<number | null> {
  return world.page.evaluate(
    (key) =>
      new Promise<number | null>((resolve, reject) => {
        const open = indexedDB.open('tabiki-attachments')
        open.onerror = () =>
          reject(open.error ?? new Error('Cannot open attachments'))
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('files')
          const read = tx.objectStore('files').get(key)
          tx.onabort = () =>
            reject(tx.error ?? new Error('Cannot read attachment'))
          tx.oncomplete = () => {
            const file = read.result as { bytes: ArrayBuffer } | undefined
            resolve(file ? file.bytes.byteLength : null)
          }
          db.close()
        }
      }),
    path,
  )
}

async function legacyAttachmentExists(
  world: TrKipWorld,
  path: string,
  create = false,
): Promise<boolean> {
  return world.page.evaluate(
    async ({ path, create }) => {
      const parts = path.split('/')
      const filename = parts.pop()!
      let folder = await navigator.storage.getDirectory()
      try {
        for (const name of ['trkip-bookings', ...parts]) {
          folder = await folder.getDirectoryHandle(name, { create })
        }
        await folder.getFileHandle(filename, { create })
        return true
      } catch (error) {
        if (
          !create &&
          error instanceof DOMException &&
          error.name === 'NotFoundError'
        ) {
          return false
        }
        throw error
      }
    },
    { path, create },
  )
}

async function waitForAttachment(
  world: TrKipWorld,
  filename: string,
): Promise<void> {
  await expect
    .poll(async () => {
      const tables = await world.readTables()
      return tables.booking_attachments.some(
        (attachment) => attachment['filename'] === filename,
      )
    })
    .toBe(true)

  await expect(world.page.getByText(filename, { exact: true })).toBeVisible()
}

Given(
  'the booking trip {string} with slug {string} is seeded',
  async function (this: TrKipWorld, name: string, slug: string) {
    this.tripName = name
    this.tripSlug = slug
    await this.seedTables(buildTripSeed(name, slug))
  },
)

When(
  'I open the booking list for {string}',
  async function (this: TrKipWorld, name: string) {
    if (!this.tripSlug) {
      throw new Error('Trip slug is not set')
    }

    await this.goto(`/trips/${this.tripSlug}/bookings`)
    await expect(this.page.getByRole('heading', { name })).toBeVisible()
  },
)

When(
  'I start creating a booking using:',
  async function (this: TrKipWorld, table: DataTable) {
    await this.page.getByRole('button', { name: 'Add booking' }).click()
    await expect(bookingFormControl(this, 'Name')).toBeVisible()
    await this.page.getByText('More', { exact: true }).click()

    const fields = table.rowsHash()
    for (const [key, value] of Object.entries(fields)) {
      await fillBookingField(this, key, value)
    }

    this.currentBookingName = fields['name']
  },
)

When('I save the booking form', async function (this: TrKipWorld) {
  await this.page.getByRole('button', { name: 'Save booking' }).click()
  if (this.currentBookingName) {
    await expect(bookingCard(this, this.currentBookingName)).toBeVisible()
  }
})

When(
  'I add the custom field {string} with value {string}',
  async function (this: TrKipWorld, key: string, value: string) {
    await this.page.getByRole('button', { name: 'Add your own line' }).click()
    const fieldInputs = this.page.getByPlaceholder('Title')
    const valueInputs = this.page.getByPlaceholder('Text')
    const index = (await fieldInputs.count()) - 1
    await fieldInputs.nth(index).fill(key)
    await valueInputs.nth(index).fill(value)
  },
)

When(
  'I change the booking status to {string}',
  async function (this: TrKipWorld, status: string) {
    await ensureEditMode(this)
    await bookingFormControl(this, 'Status').selectOption(status.toLowerCase())
    await this.page.getByRole('button', { name: 'Save booking' }).click()
    if (this.currentBookingName) {
      await expect(bookingCard(this, this.currentBookingName)).toBeVisible()
    }
  },
)

When(
  'I link the current booking to item {string}',
  async function (this: TrKipWorld, itemName: string) {
    const others = this.page.locator('.booking-stops details')
    if ((await others.getAttribute('open')) === null) {
      await others.locator('summary').click()
    }
    const row = this.page
      .locator('[data-stop-row]')
      .filter({
        has: this.page.getByText(itemName, { exact: true }),
        hasNot: this.page.getByRole('button', { name: 'Remove' }),
      })
      .first()
    await row.getByRole('button', { name: /^Add$/ }).click()
  },
)

When(
  'I update the current booking flight number to {string}',
  async function (this: TrKipWorld, flightNumber: string) {
    await ensureEditMode(this)
    await bookingFormControl(this, 'Flight number').fill(flightNumber)
    await this.page.getByRole('button', { name: 'Save booking' }).click()
  },
)

When(
  'I attach the document file {string} with mime type {string}',
  async function (this: TrKipWorld, filename: string, mimeType: string) {
    await this.page
      .locator('input[type="file"][accept=".pdf,image/*,message/rfc822"]')
      .setInputFiles({
        name: filename,
        mimeType,
        buffer: Buffer.from('document'),
      })
    await waitForAttachment(this, filename)
  },
)

When(
  'I attach the photo file {string} with mime type {string}',
  async function (this: TrKipWorld, filename: string, mimeType: string) {
    await this.page
      .locator('input[type="file"][capture="environment"]')
      .setInputFiles({
        name: filename,
        mimeType,
        buffer: Buffer.from('photo'),
      })
    await waitForAttachment(this, filename)
  },
)

When(
  'I delete the attachment {string}',
  async function (this: TrKipWorld, filename: string) {
    const row = this.page
      .locator('[data-file-row]')
      .filter({ has: this.page.getByText(filename, { exact: true }) })
      .first()
    await row.getByRole('button', { name: /^Delete$/ }).click()
    await row.getByRole('button', { name: 'Delete file' }).click()
  },
)

When(
  'I export and re-import the seeded trip',
  async function (this: TrKipWorld) {
    if (!this.tripSlug) {
      throw new Error('Trip slug is not set')
    }

    const sourceDb = new InMemorySqliteAdapter(await this.readTables())
    const sourceRepo = new TripRepository(sourceDb)
    const exportService = new ExportService((slug) =>
      sourceRepo.findWithEverything(slug),
    )
    const exportResult = await exportService.exportTrip(this.tripSlug, {
      verify: true,
    })
    expect(exportResult.verification?.passed).not.toBe(false)

    const targetDb = new InMemorySqliteAdapter()
    const targetRepo = new TripRepository(targetDb)
    const importService = new ImportService(
      targetDb,
      (slug) => targetRepo.findWithEverything(slug),
      async (slug) => (await targetRepo.findById(slug)) !== null,
    )

    const importedFiles = new Map(exportResult.files)
    const importResult = await importService.importTrip(importedFiles)
    expect(importResult.status).toBe('success')

    this.exportedFiles = importedFiles
    this.importedTrip = await targetRepo.findWithEverything(this.tripSlug)
  },
)

When('I delete the current booking', async function (this: TrKipWorld) {
  const bookingId = this.page.url().split('/').filter(Boolean).at(-1) ?? null
  await this.page.getByRole('button', { name: 'Delete booking' }).click()
  await this.page
    .getByRole('group', { name: 'Delete this booking?' })
    .getByRole('button', { name: 'Delete booking' })
    .click()

  if (this.tripSlug) {
    await expect(this.page).toHaveURL(
      new RegExp(`/trips/${escapeRegExp(this.tripSlug)}\\?sheet=bookings$`),
    )
  }

  if (!bookingId || bookingId === 'new') {
    return
  }

  await expect
    .poll(async () => {
      const tables = await this.readTables()
      return (
        tables.bookings.some((row) => row['id'] === bookingId) ||
        tables.booking_item_links.some(
          (row) => row['booking_id'] === bookingId,
        ) ||
        tables.booking_attachments.some(
          (row) => row['booking_id'] === bookingId,
        )
      )
    })
    .toBe(false)
})

Then(
  'the booking card named {string} shows type {string}',
  async function (this: TrKipWorld, name: string, type: string) {
    await expect(bookingCard(this, name)).toContainText(type)
  },
)

Then(
  'the booking card named {string} shows status {string}',
  async function (this: TrKipWorld, name: string, status: string) {
    await expect(bookingCard(this, name)).toContainText(status)
  },
)

Then(
  'the booking card named {string} shows confirmation {string}',
  async function (this: TrKipWorld, name: string, confirmation: string) {
    await expect(bookingCard(this, name)).toContainText(confirmation)
  },
)

Then(
  'the booking card named {string} shows date range {string}',
  async function (this: TrKipWorld, name: string, range: string) {
    await expect(bookingCard(this, name)).toContainText(range)
  },
)

Then(
  'the booking card named {string} shows detail badge {string}',
  async function (this: TrKipWorld, name: string, detail: string) {
    await expect(bookingCard(this, name)).toContainText(detail)
  },
)

Then(
  'the booking card named {string} shows summary {string}',
  async function (this: TrKipWorld, name: string, summary: string) {
    await expect(bookingCard(this, name)).toContainText(summary)
  },
)

Then(
  'the booking persists after app restart',
  async function (this: TrKipWorld) {
    await this.page.reload()
    if (!this.currentBookingName) {
      throw new Error('Current booking name is not set')
    }
    await expect(bookingCard(this, this.currentBookingName)).toBeVisible()
  },
)

Then(
  'the status selector does not offer {string}',
  async function (this: TrKipWorld, status: string) {
    await ensureEditMode(this)
    const options = await this.page
      .getByLabel('Status')
      .locator('option')
      .allTextContents()
    expect(options.map((option) => option.toLowerCase())).not.toContain(
      status.toLowerCase(),
    )
  },
)

Then(
  'the current booking shows {int} stops',
  async function (this: TrKipWorld, count: number) {
    if (!this.currentBookingName) {
      throw new Error('Current booking name is not set')
    }

    await expect(bookingCard(this, this.currentBookingName)).toContainText(
      `${count} stops`,
    )
  },
)

Then(
  'the item {string} shows a booking indicator',
  async function (this: TrKipWorld, itemName: string) {
    await openTripDetail(this)
    await expect(
      this.page.locator('[data-item-id]').filter({ hasText: itemName }).first(),
    ).toContainText(/booking/)
  },
)

Then(
  'the item {string} shows no booking indicator',
  async function (this: TrKipWorld, itemName: string) {
    await openTripDetail(this)
    await expect(
      this.page.locator('[data-item-id]').filter({ hasText: itemName }).first(),
    ).not.toContainText(/booking/)
  },
)

Then(
  'the attachment list shows {string}',
  async function (this: TrKipWorld, filename: string) {
    await expect(this.page.getByText(filename)).toBeVisible()
  },
)

Then(
  'the attachment list does not show {string}',
  async function (this: TrKipWorld, filename: string) {
    await expect(this.page.getByText(filename)).not.toBeVisible()
  },
)

Then(
  'the photo attachment {string} shows a thumbnail',
  async function (this: TrKipWorld, filename: string) {
    await this.page
      .getByText(filename, { exact: true })
      .scrollIntoViewIfNeeded()
    await expect(this.page.locator(`img[alt="${filename}"]`)).toBeVisible()
  },
)

Then(
  'the attachment file {string} exists on the device',
  async function (this: TrKipWorld, filename: string) {
    const filePath = await attachmentPathFor(this, filename)
    expect(await indexedAttachmentSize(this, filePath)).toBeGreaterThan(0)
  },
)

Given(
  'the old private folder holds a file at the same path as {string}',
  async function (this: TrKipWorld, filename: string) {
    const filePath = this.attachmentPaths[filename]
    expect(filePath).toBeTruthy()
    expect(await legacyAttachmentExists(this, filePath, true)).toBe(true)
  },
)

Then(
  'the attachment file {string} is removed from the device',
  async function (this: TrKipWorld, filename: string) {
    const filePath = this.attachmentPaths[filename]
    expect(filePath).toBeTruthy()
    expect(await indexedAttachmentSize(this, filePath)).toBeNull()
    expect(await legacyAttachmentExists(this, filePath)).toBe(false)
  },
)

Then(
  'the imported trip contains the booking {string} with status {string}',
  function (this: TrKipWorld, name: string, status: string) {
    const booking = this.importedTrip?.bookings?.find(
      (entry) => entry.name === name,
    )
    expect(booking?.status).toBe(status.toLowerCase())
  },
)

Then(
  'the imported booking {string} keeps confirmation {string}',
  function (this: TrKipWorld, name: string, confirmation: string) {
    const booking = this.importedTrip?.bookings?.find(
      (entry) => entry.name === name,
    )
    expect(booking?.confirmation_code).toBe(confirmation)
  },
)

Then(
  'the imported booking {string} remains linked to item {string}',
  function (this: TrKipWorld, bookingName: string, itemName: string) {
    const booking = this.importedTrip?.bookings?.find(
      (entry) => entry.name === bookingName,
    )
    const item = this.importedTrip?.items.find(
      (entry) => entry.name === itemName,
    )
    const link = this.importedTrip?.booking_links?.find(
      (entry) => entry.booking_id === booking?.id && entry.item_id === item?.id,
    )
    expect(link).toBeTruthy()
  },
)

Then(
  'the imported booking {string} preserves attachment metadata',
  function (this: TrKipWorld, bookingName: string) {
    const booking = this.importedTrip?.bookings?.find(
      (entry) => entry.name === bookingName,
    )
    const attachments = this.importedTrip?.booking_attachments?.filter(
      (entry) => entry.booking_id === booking?.id,
    )
    expect(attachments?.length).toBeGreaterThan(0)
  },
)

Then(
  'the booking list does not contain {string}',
  async function (this: TrKipWorld, name: string) {
    await expect(bookingCard(this, name)).toHaveCount(0)
  },
)
