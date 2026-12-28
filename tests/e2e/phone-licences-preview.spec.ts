import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { installSeededDb, stayOnFirstPage } from '../helpers/seeded-db'
import { stubNetwork } from '../helpers/real-database'
import type { noticesFor } from '../../scripts/web-licences'

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })

test('read the notices inside Capacitor for Android', () => {
  const copy = test.info().outputPath('android.json')
  execFileSync(process.execPath, [
    'scripts/native-licences.mjs',
    copy,
    resolve('node_modules/@capacitor/android'),
  ])
  const report = JSON.parse(
    readFileSync(copy, 'utf8'),
  ) as ReturnType<typeof noticesFor>
  const cap = report.parts.find((part) => part.name === '@capacitor/android')!
  expect(cap.licence).toBe('MIT, Apache-2.0, BSD-3-Clause')
  const terms = report.texts[cap.text]
  for (const name of [
    'Ivan Pusic',
    'Google Inc.',
    'The Android Open Source Project',
    'The Chromium Authors',
  ])
    expect(terms).toContain(name)
  for (const file of [
    'node_modules/@capacitor/android/LICENSE',
    'node_modules/pdfjs-dist/LICENSE',
    'scripts/licences/chromium.txt',
  ])
    expect(terms).toContain(readFileSync(file, 'utf8'))
})

test('preview the licences from the new packages', async ({ page }) => {
  execFileSync(process.execPath, ['scripts/native-licences.mjs'], {
    env: { ...process.env, CAPACITOR_PLATFORM_NAME: 'ios' },
  })
  const web = 'build/licences/web.json'
  const native = 'ios/App/App/public/native-licences.json'
  const names = new Set<string>()
  for (const file of [web, native]) {
    const data = JSON.parse(
      readFileSync(file, 'utf8'),
    ) as ReturnType<typeof noticesFor>
    for (const { name, version } of data.parts) names.add(name + '@' + version)
  }
  expect(names.has('maplibre-gl@5.24.2')).toBe(true)
  expect(names.has('@mapbox/tiny-sdf@2.1.0')).toBe(true)
  expect(names.has('@maplibre/geojson-vt@6.1.0')).toBe(true)
  await stayOnFirstPage(page)
  await installSeededDb(page, {})
  await stubNetwork(page)
  await page.goto('/settings?show=licences')
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  const link = page.getByRole('link', { name: 'Open source licences' })
  await expect(link).toHaveCount(0)
  await page.getByRole('link', { name: 'Trips' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.route('**/web-licences.json', (route) =>
    route.fulfill({ path: web }),
  )
  await page.route('**/native-licences.json', (route) =>
    route.fulfill({ path: native }),
  )
  await page.evaluate(() => {
    // Capacitor reads the bridge again when Settings loads PhoneCopyWords.
    Object.assign(window, {
      webkit: { messageHandlers: { bridge: {} } },
      Capacitor: {
        isNativePlatform: () => true,
        PluginHeaders: [
          {
            name: 'PhoneBackup',
            methods: [{ name: 'state', rtype: 'promise' }],
          },
        ],
        nativePromise: () =>
          Promise.resolve({ wasRestored: false, copy: 'at-apple' }),
      },
    })
  })
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText(/Apple holds the key/)).toBeVisible()
  await link.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'pictures/settings.png' })
  await link.click()
  await expect(page).toHaveTitle('Open source licences - Tabiki')
  const summaries = page.locator('summary')
  await expect(summaries).toHaveCount(names.size)
  const shot = async (file: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const overflow = await page.locator('main').evaluate(
      (main) => main.scrollWidth - main.clientWidth,
    )
    expect(overflow).toBe(0)
    await page.screenshot({ path: 'pictures/' + file + '.png' })
  }
  await shot('licences')
  const find = page.getByRole('searchbox')
  await find.fill('@capacitor/ios')
  await expect(summaries).toHaveCount(1)
  await summaries.click()
  await expect(page.locator('details p')).toContainText('MIT License')
  await shot('ios')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 320, height: 568 })
  await find.fill('maplibre-gl-style-spec')
  await expect(summaries).toHaveCount(1)
  await summaries.click()
  await expect(page.locator('details p')).toBeVisible()
  await shot('narrow')
  await page.getByRole('button', { name: 'Back to Settings' }).click()
  await expect(link).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
})

test('an Android package name fits before its arrow at 320 pixels', async ({
  page,
}) => {
  const copy = test.info().outputPath('android.json')
  const name = 'androidx.versionedparcelable:versionedparcelable'
  execFileSync(process.execPath, [
    'scripts/native-licences.mjs',
    copy,
    resolve('node_modules/@capacitor/android'),
    name + ':1.1.1',
  ])
  await page.setViewportSize({ width: 320, height: 568 })
  await stayOnFirstPage(page)
  await installSeededDb(page, {})
  await stubNetwork(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'Settings' }).waitFor()
  await page.evaluate(() => {
    Object.assign(window, {
      androidBridge: {},
      Capacitor: {
        isNativePlatform: () => true,
        PluginHeaders: [
          { name: 'PhoneBackup', methods: [{ name: 'state', rtype: 'promise' }] },
        ],
        nativePromise: () =>
          Promise.resolve({ wasRestored: false, copy: 'possible' }),
      },
    })
  })
  await page.route('**/web-licences.json', (route) =>
    route.fulfill({ path: 'build/licences/web.json' }),
  )
  await page.route('**/native-licences.json', (route) =>
    route.fulfill({ path: copy }),
  )
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Open source licences' }).click()
  const find = page.getByRole('searchbox')
  await find.fill('VERSIONEDPARCELABLE')
  const list = page.locator('summary')
  await expect(list).toHaveCount(1)
  await expect(list).toContainText(name)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const label = list.locator('span').first()
  const over = () => label.evaluate((el) => el.scrollWidth - el.clientWidth)
  const old = await page.addStyleTag({
    content: 'summary span { overflow-wrap: normal !important }',
  })
  console.log('Package name before the new rule', await over())
  await page.screenshot({ path: 'pictures/long-before.png' })
  await old.evaluate((style) => {
    style.parentNode?.removeChild(style)
  })
  console.log('Package name with the new rule', await over())
  expect(await over()).toBe(0)
  await list.click()
  await expect(page.locator('details p')).toContainText('Apache License')
  await page.screenshot({ path: 'pictures/long-after.png' })
  await find.fill('Tabiki')
  await expect(list).toHaveCount(2)
  await expect(list.last()).toContainText('1.000')
  await list.last().click()
  await expect(page.locator('details p')).toContainText('MIT License')
  await page.screenshot({ path: 'pictures/tabiki.png' })
})
