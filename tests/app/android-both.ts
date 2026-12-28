/** Install both apps on a new phone, then run npx tsx tests/app/android-both.ts. */
import { phoneApps } from '../../capacitor.config'
import { zipSample } from '../helpers/real-database'
import {
  connect,
  expect,
  ignoreClosedConnections,
  openApp,
  stopApp,
} from './android-phone'
import { takePicture } from './android-windows'

ignoreClosedConnections()
const phone = await connect()
const { test, store } = phoneApps
const SCREEN_MS = 5000

/** Both copies have the same trip ID. Only the names differ. */
async function importTrip(appId: string, name: string): Promise<void> {
  const page = await openApp(phone, appId)
  await expect(page.getByText('No trips yet')).toBeVisible()
  await page.getByRole('button', { name: 'New trip or import' }).click()
  await page.getByRole('button', { name: 'Import a trip' }).click()
  await page.waitForURL(/\/import/)
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_file, text) => text.replace('Portugal Sample', name)),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(/\/trips\/portugal-sample/)
  stopApp(appId)
}

async function checkTrip(appId: string, own: string, other: string) {
  const page = await openApp(phone, appId)
  const list = page.locator('.field-journal')
  await expect(list.getByRole('button', { name: own })).toBeVisible()
  await expect(list.getByRole('button', { name: other })).toHaveCount(0)
  // Android can still show "Loading trips" after the page has both answers.
  await page.waitForTimeout(SCREEN_MS)
  await takePicture(phone, `app-check/${appId}.png`)
  stopApp(appId)
  console.log(`OK  Only ${own} came back in ${appId}`)
}

try {
  const first = 'Portugal Sample A'
  const second = 'Portugal Sample B'
  await importTrip(test.appId, first)
  await importTrip(store.appId, second)
  await checkTrip(test.appId, first, second)
  await checkTrip(store.appId, second, first)
} finally {
  await phone.close()
}
