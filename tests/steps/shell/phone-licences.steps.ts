import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { TrKipWorld } from '../support/world'

const link = { name: 'Open source licences' }
const androidPart = 'androidx.versionedparcelable:versionedparcelable'

Given(
  'the phone has a licence for its pages and one for the phone',
  async function (this: TrKipWorld) {
    await this.seedTables({})
    await this.goto()
    await this.page.getByRole('link', { name: 'Settings' }).waitFor()
    // Keep the browser database. Only Settings needs to see the phone.
    await this.page.evaluate(() => {
      // Capacitor reads the bridge again when Settings loads PhoneCopyWords.
      Object.assign(window, {
        androidBridge: {},
        Capacitor: {
          isNativePlatform() {
            return true
          },
          PluginHeaders: [
            {
              name: 'PhoneBackup',
              methods: [{ name: 'state', rtype: 'promise' }],
            },
          ],
          nativePromise() {
            return Promise.resolve({ wasRestored: false, copy: 'possible' })
          },
        },
      })
    })
    for (const file of ['web', 'native']) {
      const name = file === 'web' ? 'web' : androidPart
      await this.page.route(`**/${file}-licences.json`, (route) =>
        route.fulfill({
          json: {
            parts: [{ name, version: '1.2.3', licence: 'MIT', text: 0 }],
            texts: [`Full text for ${file}`],
          },
        }),
      )
    }
  },
)

When('I open the licences from Settings', async function (this: TrKipWorld) {
  await this.page.getByRole('link', { name: 'Settings' }).click()
  await this.page.getByRole('link', link).click()
})

Then(
  'I can find a phone part by name and read its version and licence',
  async function (this: TrKipWorld) {
    const list = this.page.locator('summary')
    await expect(list).toHaveCount(2)
    await this.page.setViewportSize({ width: 320, height: 568 })
    await this.page.getByRole('searchbox').fill('VERSIONEDPARCELABLE')
    await expect(list).toHaveCount(1)
    await expect(list).toContainText(androidPart)
    await expect(list).toContainText('1.2.3')
    await expect(list).toContainText('MIT')
    await this.page.evaluate(() => document.fonts.ready.then(() => undefined))
    const name = list.locator('span').first()
    expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await list.click()
    await expect(this.page.getByText('Full text for native')).toBeVisible()
  },
)

Then('I can go back to Settings', async function (this: TrKipWorld) {
  await this.page.getByRole('button', { name: 'Back to Settings' }).click()
  const title = this.page.getByRole('heading', { name: 'Settings' })
  await expect(title).toBeVisible()
  await this.page.goBack()
  await expect(this.page).toHaveURL(/\/$/)
})

Then(
  'Settings has no link to the phone licences',
  async function (this: TrKipWorld) {
    const title = this.page.getByRole('heading', { name: 'Settings' })
    await expect(title).toBeVisible()
    await expect(this.page.getByRole('link', link)).toHaveCount(0)
  },
)
