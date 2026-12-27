import { expect, test } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'

test('opening a booking reads the change saved in another window', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  await stubNetwork(page)
  await importSample(page)
  await page.getByRole('tab', { name: 'Bookings' }).click()
  const flight = page.getByText('Flight to Lisbon', { exact: true })
  await expect(flight).toBeVisible()

  const other = await context.newPage()
  try {
    await stubNetwork(other)
    await other.goto('/trips/portugal-sample/bookings/sample-flight-out')
    const edit = other.getByRole('button', { name: 'Edit', exact: true })
    await edit.click()
    await other.getByLabel('Name', { exact: true }).fill('Evening flight')
    await other.getByRole('button', { name: 'Save booking' }).click()
    await expect(edit).toBeVisible()

    // The first page already read the trip. Open the booking without a reload.
    await flight.click()
    await expect(
      page.getByRole('heading', { name: 'Evening flight', level: 1 }),
    ).toBeVisible()
  } finally {
    await other.close()
  }
})
