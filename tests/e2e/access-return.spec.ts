import { test, expect, type Page } from '@playwright/test'
import { phone } from '@test/helpers/filled-trip'
import { stubNetwork } from '@test/helpers/real-database'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ retries: 0 })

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

test('the old link goes below the bar after Back', async ({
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
  await licences.evaluate((link) => link.removeAttribute('data-follow-focus'))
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
  await expect(licences).not.toBeInViewport()
  await expect(licences).toBeFocused()
})
