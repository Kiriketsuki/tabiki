/** Issue 518: the form of a booking asks each thing once, with the word of its kind. */
import { expect, test } from '@playwright/test'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb, readSeededTables } from '@test/helpers/seeded-db'

const TRIP = '/trips/portugal-sample'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block',
})
test.beforeEach(({ page }) => installSeededDb(page, seedOf(sampleTrip())))

test('a new flight has its departure in both places', async ({ page }) => {
  await page.goto(`${TRIP}/bookings/new`)
  const save = page.getByRole('button', { name: 'Save booking' })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await save.tap()
  await expect(page.getByRole('alert')).toHaveText('Give the booking a name.')
  const name = page.getByLabel('Name', { exact: true })
  await expect(name).toBeFocused()

  await name.fill('Flight home')
  await page.getByLabel('Kind of booking').selectOption('flight')
  for (const word of ['Start', 'End', 'Company', 'Departure date'])
    await expect(page.getByLabel(word, { exact: true })).toHaveCount(0)
  const departure = page.getByLabel('Departure', { exact: true })
  await departure.fill('2027-05-16')
  await departure.press('Enter')
  await page.getByRole('button', { name: 'Add a time to Departure' }).tap()
  await page.getByLabel('Departure time').fill('19:40')
  await page.getByText('More', { exact: true }).tap()
  await page.getByLabel('Airline').fill('Example Air')
  await save.tap()
  await expect(page.locator('.paper-ticket')).toContainText(
    /Departure\s*Sun 16 May, 19:40/,
  )

  const { bookings } = await readSeededTables(page)
  const saved = bookings.find((row) => row['name'] === 'Flight home')!
  expect(saved).toMatchObject({
    date_start: '2027-05-16T19:40',
    provider: 'Example Air',
  })
  // The details of the kind stand in this column.
  expect(JSON.parse(String(saved['extra_fields']))).toMatchObject({
    details: { departure_time: '2027-05-16T19:40', airline: 'Example Air' },
  })
})

test('a hotel shows the time of the ticket beside its date', async ({
  page,
}) => {
  await page.goto(`${TRIP}/bookings/sample-hotel-lisbon`)
  const ticket = await page.locator('.paper-ticket').innerText()
  await page.getByRole('button', { name: 'Edit', exact: true }).tap()
  await expect(page.getByLabel('Check-in', { exact: true })).toHaveValue(
    '2027-05-10',
  )
  await expect(page.getByLabel('Check-in time')).toHaveValue('15:00')
  await expect(page.getByLabel('Check-out time')).toHaveValue('11:00')
  await page.getByRole('button', { name: 'Save booking' }).tap()
  await expect(page.locator('.paper-ticket')).toHaveText(
    new RegExp(ticket.split('\n')[0]),
  )
  expect(await page.locator('.paper-ticket').innerText()).toBe(ticket)
})
