/** Check the open screen in both themes before moving on to the next one. */
import { expect, test, type Locator } from '@playwright/test'
import { faultsInBothThemes } from '@test/helpers/accessibility'
import {
  booking,
  fillPhone,
  flight,
  phone,
  trip,
} from '@test/helpers/filled-trip'
import { previewSample, stubNetwork } from '@test/helpers/real-database'

test.use({ ...phone, reducedMotion: 'reduce' })

test('each screen has names and enough contrast by day and by night', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const faults: string[] = []
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' }).first()
  const check = (screen: string, ready: Locator) =>
    test.step(screen, async () => {
      await expect(ready).toBeVisible()
      faults.push(...(await faultsInBothThemes(page, screen)))
    })

  await stubNetwork(page)
  await page.goto('/')
  await check('no trips', page.getByText('No trips yet.'))
  // The import buttons use capture and click. Let time run between the two.
  await page.goto('/import')
  await check('import', button('Choose a file'))
  await button('Text').click()
  await check('text', page.getByRole('textbox'))

  await fillPhone(page)
  await check('settings', button('Restore'))
  await page.goto('/')
  await check('trips', page.locator('.field-journal__row').first())
  await button(/New trip or import/).click()
  await check('add', button('Start a new trip'))
  await button('Start a new trip').click()
  await check('new trip', button('Create trip'))

  await previewSample(page, (_name, text) =>
    text.replaceAll('Arrive in Lisbon', 'Land in Lisbon'),
  )
  await check('preview', button('Import'))
  await button('Import').click()
  await check('compare trips', button('Save this trip'))

  await page.goto(trip + '/today')
  await check('today', page.locator('.today-next'))
  await page.goto(trip)
  await check('plan', page.locator('.open-day__stops button').first())
  await page.locator('.open-day__stops button').first().click()
  await check('stop', button('Edit'))
  await button('Edit').click()
  await check('edit stop', page.locator('#stop-name'))

  await page.goto(trip + '?sheet=bookings')
  await check('bookings', page.locator('.bookings-tab__row').first())
  await page.goto(booking(flight))
  await check('booking', button('Edit'))
  await expect(page.locator('.booking-times')).toMatchAriaSnapshot(`
    - term: Departure
    - definition: Sun 9 May, 23:50
    - term: Arrival
    - definition: Mon 10 May, 09:10
  `)
  await page.goto(booking('new'))
  await check('new booking', button(/^Save/))
  await page.goto(trip + '?sheet=budget')
  await check('budget', button('Change'))
  await button('Change').click()
  await check('edit budget', button('Save budget'))

  await page.goto(trip + '/share')
  await check('share', page.getByRole('heading', { level: 1 }))
  await page.goto('/s')
  await check('shared link', page.getByRole('heading', { level: 1 }))
  await page.goto('/open-file')
  await check('file from another app', page.getByRole('heading', { level: 1 }))
  await page.goto('/privacy.html')
  await check('privacy', page.getByRole('heading', { level: 1 }))

  await page.goto(trip)
  await button('By hour').click()
  await check('by hour', page.locator('.plan-hour-column').first())
  await button('Whole trip').click()
  await check('whole trip', page.locator('.plan-trip-overview'))
  await button('By day').click()
  await button('Find a place').click()
  const tools = page.getByRole('region', { name: 'Find a place' })
  await tools.getByText('Stops and ways', { exact: true }).press('Enter')
  await check('map tools', tools.getByRole('list', { name: 'Stops and ways' }))

  expect(faults).toEqual([])
})
