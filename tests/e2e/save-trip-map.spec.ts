import { test, expect, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'

test.use({ viewport: { width: 390, height: 664 }, serviceWorkers: 'block' })

async function openTrip(page: Page) {
  await stubNetwork(page)
  await page.clock.setFixedTime(new Date('2027-04-27T12:00:00Z'))
  const planet = 'https://tiles.openfreemap.org/planet'
  const calls = { mode: 'large', count: 0, bodies: 0 }
  await page.route(
    /^https:\/\/tiles\.openfreemap\.org\/planet(?:\/|$)/,
    (route) => {
      calls.count++
      if (calls.mode === 'lost') return route.abort()
      const headers = { 'Access-Control-Allow-Origin': '*' }
      if (route.request().url() === planet)
        return route.fulfill({
          headers,
          json: { tiles: [planet + '/20261220_080001_pt/{z}/{x}/{y}.pbf'] },
        })
      if (route.request().method() === 'HEAD')
        return route.fulfill({
          headers: {
            ...headers,
            'Content-Length': calls.mode === 'large' ? '50000001' : '2',
          },
        })
      calls.bodies++
      return route.fulfill({ headers, body: Buffer.from([26, 0]) })
    },
  )
  await importSample(page)
  return calls
}

async function tools(page: Page) {
  await page.getByTestId('map-layer-control-pill').click()
  return page.getByTestId('map-layer-control')
}

test('offers a smaller map, saves on request and keeps that map after a lost signal', async ({
  page,
  context,
}) => {
  test.setTimeout(120000)
  const calls = await openTrip(page)
  const reminder = page.getByRole('button', {
    name: 'Save the map for use without a signal',
  })
  await reminder.click()
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await expect(panel).toContainText('About 21 MB')
  expect(calls.count).toBe(0)
  const save = panel.getByRole('button', { name: 'Save map', exact: true })
  await save.click()
  await panel.getByRole('button', { name: 'Use less detail' }).click()
  await expect(panel).toContainText('About 11 MB')
  expect(calls.bodies).toBe(0)
  calls.mode = 'ok'
  await save.click()
  await expect(panel).toContainText('Map saved', { timeout: 60000 })
  expect(calls.bodies).toBe(141)
  const saved = await panel.locator('time').first().getAttribute('datetime')
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(reminder).toHaveCount(0)
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText(
    'OpenFreeMap',
  )
  await (await tools(page)).getByRole('button', { name: 'Saved map' }).click()
  await panel.getByRole('button', { name: 'Save again' }).click()
  calls.mode = 'lost'
  await save.click()
  await expect(panel).toContainText(
    'The signal is gone. Tabiki saved nothing. Try again.',
    { timeout: 20000 },
  )
  await expect(panel).toContainText('is still on this phone')
  await expect(panel.locator('time').first()).toHaveAttribute(
    'datetime',
    saved!,
  )
  await panel.getByRole('button', { name: 'Close' }).click()
  const line = page.locator('.map-margin__note').getByRole('status')
  await expect(line).toBeEmpty()
  await context.setOffline(true)
  await expect(line).toHaveText('No signal. You see your saved map.')
  await expect(line).toBeVisible()
  await expect(page.getByTestId('destination-marker').first()).toBeVisible()
  await expect(
    page.getByText('Your stops stay on the map', { exact: false }),
  ).toHaveCount(0)
})

test('saves the map while Firefox still asks to keep the data', async ({
  page,
}) => {
  // Firefox gives no answer until the person decides.
  await page.addInitScript(() => {
    StorageManager.prototype.persist = () => new Promise(() => {})
  })
  const calls = await openTrip(page)
  calls.mode = 'ok'
  await page
    .getByRole('button', { name: 'Save the map for use without a signal' })
    .click()
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await panel.getByRole('button', { name: 'Save map', exact: true }).click()
  await expect(panel).toContainText('Map saved', { timeout: 60_000 })
})

test('says Ready for flight mode only after Tabiki saved itself', async ({
  page,
}) => {
  test.setTimeout(90_000)
  // The first visit still downloads the app until the test says that it is there.
  await page.addInitScript(() => {
    const saved = new Promise((resolve) =>
      Object.assign(window, { finishCopy: resolve }),
    )
    Object.defineProperty(ServiceWorkerContainer.prototype, 'ready', {
      get: () => saved,
    })
  })
  const calls = await openTrip(page)
  calls.mode = 'ok'
  await page
    .getByRole('button', { name: 'Save the map for use without a signal' })
    .click()
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await panel.getByRole('button', { name: 'Save map', exact: true }).click()
  await expect(panel).toContainText('Map saved', { timeout: 60_000 })
  await expect(panel).toContainText('Tabiki saves itself on this device.')
  await expect(panel).not.toContainText('Ready for flight mode')

  await page.evaluate(() =>
    (window as unknown as { finishCopy: () => void }).finishCopy(),
  )
  await expect(panel).toContainText('Ready for flight mode')
  await expect(panel).not.toContainText('Tabiki saves itself')
})

test('keeps the pins visible without a saved map or a signal', async ({
  page,
  context,
}) => {
  test.setTimeout(60000)
  const calls = await openTrip(page)
  await expect(page.getByTestId('destination-marker').first()).toBeVisible()
  await context.setOffline(true)
  await expect(
    page.getByText('Your stops stay on the map without a signal.'),
  ).toBeVisible()
  await expect(page.getByTestId('destination-marker').first()).toBeVisible()
  await expect(
    page.getByText(/Download a trip region|all data is saved/),
  ).toHaveCount(0)
  await context.setOffline(false)
  await (await tools(page)).getByRole('button', { name: 'Save map' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Map without a signal' }),
  ).toBeVisible()
  expect(calls.count).toBe(0)
})
