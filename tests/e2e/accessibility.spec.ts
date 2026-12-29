/** Check the open screen in both themes before moving on to the next one. */
import { expect, test, type Locator, type Page } from '@playwright/test'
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

async function phoneSettings(page: Page) {
  // Use a small list like the two files inside the phone app.
  // Start the app as usual. Only Settings needs the parts of the phone.
  await page.goto('/')
  const settings = page.getByRole('link', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await page.evaluate(() => {
    const answer = new Promise((resolve) => {
      window.addEventListener(
        'backup-ready',
        () => resolve({ wasRestored: false, copy: 'at-apple' }),
        { once: true },
      )
    })
    Object.assign(window, {
      androidBridge: {},
      Capacitor: {
        isNativePlatform: () => true,
        PluginHeaders: [
          {
            name: 'PhoneBackup',
            methods: [{ name: 'state', rtype: 'promise' }],
          },
        ],
        nativePromise: () => answer,
      },
    })
  })
  const phonePart = 'androidx.versionedparcelable:versionedparcelable'
  await page.route('**/*-licences.json', (route) => {
    const name = route.request().url().endsWith('/native-licences.json')
      ? phonePart
      : 'Web part'
    return route.fulfill({
      json: {
        parts: [{ name, version: '1.2.3', licence: 'MIT', text: 0 }],
        texts: ['Terms of the sample licence'],
      },
    })
  })
  const licences = page.getByRole('link', { name: 'Open source licences' })
  const back = page.getByRole('button', { name: 'Back to Settings' })
  const search = page.getByRole('searchbox', { name: 'Find a part or licence' })
  const showBackup = () =>
    page.evaluate(() => window.dispatchEvent(new Event('backup-ready')))
  return { settings, licences, phonePart, back, search, showBackup }
}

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
  await page.goto('/import')
  await check('import', button('Choose a file'))
  await button('Text').click()
  await check('import of a text', page.locator('textarea').first())

  await fillPhone(page)
  await check('settings', button('Restore'))
  await page.goto('/')
  await check('trips', page.locator('.field-journal__row').first())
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
  await button('By hour').click()
  await check('by hour', page.locator('.plan-hour-column').first())
  await button('Whole trip').click()
  await check('whole trip', page.locator('.plan-trip-overview'))
  await button('By day').click()
  await button('Find a place').click()
  const tools = page.getByRole('region', { name: 'Find a place' })
  await tools.getByText('Stops and ways', { exact: true }).press('Enter')
  await check('map tools', tools.getByRole('list', { name: 'Stops and ways' }))
  await page.keyboard.press('Escape')
  await expect(tools).toBeHidden()

  // Open the tabs of this trip without loading the database or the map again.
  // The window tests check the popups and their focus in both themes.
  await page.getByRole('tab', { name: 'bookings' }).click()
  await check('bookings', page.locator('.bookings-tab__row').first())
  await page.getByRole('tab', { name: 'budget' }).click()
  await check('budget', button('Change'))
  await button('Change').click()
  await check('budget form', button('Save budget'))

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

  await page.goto(trip + '/share')
  await check('share', page.getByRole('heading', { level: 1 }))
  await page.goto('/s')
  await check('shared link', page.getByRole('heading', { level: 1 }))
  await page.goto('/open-file')
  await check('file from another app', page.getByRole('heading', { level: 1 }))
  await page.goto('/privacy.html')
  await check('privacy', page.getByRole('heading', { level: 1 }))

  const { settings, licences, phonePart, back, search, showBackup } =
    await phoneSettings(page)
  await showBackup()
  await settings.press('Enter')
  await licences.press('Enter')
  await expect(back).toBeFocused()
  await expect(search).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  const part = page.locator('summary').filter({ hasText: phonePart })
  await part.press('Enter')
  await check(
    'open source licences',
    page.getByText('Terms of the sample licence'),
  )
  await page.setViewportSize({ width: 320, height: 568 })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '312%'
  })
  await expect(part).toBeFocused()
  await expect(part).toBeInViewport({ ratio: 0.5 })
  await search.focus()
  await page.keyboard.press('Tab')
  await expect(part).toBeFocused()
  await expect(part).toBeInViewport({ ratio: 0.5 })
  await back.press('Enter')
  await expect(licences).toBeFocused()
  await expect(licences).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(back).toBeFocused()
  await page.goBack()
  await expect(licences).toBeFocused()

  expect(faults).toEqual([])
})

// A key press in the same page can keep :focus-visible on the link after a tap.
// Use a fresh page for the return by touch, as on the iPhone.
test('the licence link stays in view when the phone answers after Back', async ({
  page,
}) => {
  await stubNetwork(page)
  await page.setViewportSize({ width: 414, height: 896 })
  const { settings, licences, back, search, showBackup } =
    await phoneSettings(page)
  await page.locator('main').evaluate((main) => {
    document.documentElement.style.fontSize = '312%'
    // WebKit on the iPhone does not keep the scroll anchor.
    main.style.setProperty('overflow-anchor', 'none')
  })
  await settings.tap()
  await licences.tap()
  await expect(back).toBeFocused()
  await expect(search).toBeVisible()
  await back.tap()
  await expect(licences).toBeFocused()
  await expect(licences).toBeInViewport({ ratio: 1 })
  const note = page.getByText(/If the backup of your iPhone/)
  await expect(note).toHaveCount(0)
  // Let the browser finish its own scroll before the backup note appears.
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    )
  })
  await showBackup()
  await expect(note).toBeVisible()
  await expect(licences).toBeInViewport({ ratio: 1 })
  await expect(licences).toBeFocused()
})
