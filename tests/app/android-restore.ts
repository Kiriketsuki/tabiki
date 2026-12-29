/** Run after the update check, with empty trips and no signal. */
import type { Page } from '@playwright/test'
import {
  connect,
  expect,
  flightMode,
  ignoreClosedConnections,
  openApp,
  startFlightMode,
  stopApp,
} from './android-phone'
import { takePicture } from './android-windows'
import { bundlePage } from './database/bundle'
import { twoTrips } from './walk/backup'

const script = await bundlePage('tests/app/walk/restore.ts')
const walk = (page: Page) =>
  page.evaluateHandle<typeof import('./walk/restore')>(
    `${script}\n;databaseTest`,
  )

ignoreClosedConnections()
const phone = await connect()
try {
  await startFlightMode()
  const page = await openApp(phone)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(
    page.getByRole('button', { name: 'Restore', exact: true }),
  ).toBeEnabled()
  const { edited, original } = await twoTrips()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'trips.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(original),
  })
  const steps = await walk(page)
  await steps.evaluate(
    (app, bytes) => app.restoreEdit(new Blob([new Uint8Array(bytes)])),
    [...edited],
  )
  await takePicture(phone, 'app-check/restore-choices.png')
  console.log('OK  Both restore choices keep the right codes and files.')

  stopApp()
  const reopened = await walk(await openApp(phone))
  await reopened.evaluate((app) => app.checkAfterRestart())
  await takePicture(phone, 'app-check/restore-again.png')
  console.log(
    'OK  Both trips still have the expected codes and files after restart.',
  )
} catch (error) {
  await phone
    .screenshot({ path: 'app-check/restore-fault.png' })
    .catch(() => undefined)
  throw error
} finally {
  await phone.close()
  flightMode('disable')
}
