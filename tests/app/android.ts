/**
 * Walks through the test app on a virtual Android phone.
 * Install the app first, then run: npx tsx tests/app/android.ts
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { zipSample } from '../helpers/real-database'
import { closeWithDriver } from './android-driver'
import {
  ACTIVITY,
  adb,
  APP,
  connect,
  flightMode,
  ignoreClosedConnections,
  openApp,
  START_LIMIT,
  startFlightMode,
  stopApp,
} from './android-phone'
import { DARK_POINTS, darkPoints } from './android-picture'
import { checkSaves } from './android-save'
import { takePicture } from './android-windows'
import { checkReportCleanup } from './database/report-cleanup'
import { checkExportCleanup } from './walk/export'

const OUT = 'app-check'
const STOPS = 40
const BOOKING = '/trips/portugal-sample/bookings/sample-flight-out'
/** A ticket with Japanese letters needs an extra file of the app. */
const TICKET = 'UniJIS-UTF16-H.pdf'
const SCREEN_MS = 5000
const MAP_MS = 15_000
/** A slow virtual phone needed two seconds until its keyboard was gone. */
const KEYBOARD_MS = 4000
/**
 * The default delay until a note is on the disk is five seconds. A batch of notes can
 * reach the disk earlier or later.
 */
const NOTE_MS = 10_000

mkdirSync(OUT, { recursive: true })
// A slow virtual phone shows a warning about its own start screen on each picture.
adb('settings', 'put', 'global', 'hide_error_dialogs', '1')
adb('am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS')
ignoreClosedConnections()
const phone = await connect()

const picture = (name: string) => takePicture(phone, `${OUT}/${name}.png`)

/** Opens every day and counts the stops, so that no part can be missing. */
async function countStops(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open all days' }).click()
  await expect(page.locator('[data-item-id]')).toHaveCount(STOPS, {
    timeout: START_LIMIT,
  })
}

const openBooking = (page: Page) => page.goto(new URL(BOOKING, page.url()).href)

/** True when the strip behind the clock has the colour of the page under it. */
async function hasOnePaper(page: Page): Promise<boolean> {
  const png = (await takePicture(phone)).toString('base64')
  return page.evaluate(`(async () => {
    const bytes = Uint8Array.from(atob('${png}'), (sign) => sign.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes]))
    const { width, height } = image
    const pen = new OffscreenCanvas(width, height).getContext('2d')
    pen.drawImage(image, 0, 0)
    const colourAt = (x, y) => pen.getImageData(x, y, 1, 1).data.join()
    return colourAt(width / 2, 10) === colourAt(width - 8, height / 2)
  })()`)
}

async function step(name: string, run: () => Promise<void>): Promise<void> {
  const start = Date.now()
  await run()
  console.log(`OK  ${name}, ${((Date.now() - start) / 1000).toFixed(1)} s`)
}

try {
  let page = await openApp(phone)
  await step('Open the app', () => picture('1-start').then(() => undefined))

  await step('Follow the day and the night of the phone', async () => {
    // The way back to the day must work too.
    for (const night of ['no', 'yes', 'no']) {
      stopApp()
      adb('cmd', 'uimode', 'night', night)
      page = await openApp(phone)
      // Playwright tells each page that it is day, if nobody stops it.
      await page.emulateMedia({ colorScheme: null })
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        night === 'yes' ? 'dark' : 'light',
      )
    }
  })

  await step('Show the version', async () => {
    const { APP_VERSION, VITE_APP_VERSION } = process.env
    const phoneSays = adb('dumpsys', 'package', APP).toString()
    expect(phoneSays).toContain(`versionName=${APP_VERSION}\n`)
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page.getByText(`Version ${VITE_APP_VERSION}`)).toBeVisible()
    await page.getByRole('link', { name: 'Trips' }).click()
  })

  await step('Ask for two rights and no more', async () => {
    const [, asked = ''] =
      /requested permissions:\s*([^]*?)\n\s*\S+ permissions:/.exec(
        adb('dumpsys', 'package', APP),
      ) ?? []
    const rights = asked
      .split('\n')
      .map((line) => line.trim().split(':')[0])
      // A part of Android makes this one for the app itself, and no other app sees it.
      .filter((name) => !name.startsWith(APP))
    expect(rights.toSorted()).toEqual([
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.INTERNET',
    ])
    return Promise.resolve()
  })

  await step('Check space, concurrent saves and the private copy', async () => {
    const cache = () => adb('su', '0', 'ls', `/data/data/${APP}/cache`)
    expect(await page.evaluate(checkExportCleanup)).toBe('reload')
    expect(cache()).toContain('tabiki-exports')
    await page.reload()
    // A slow virtual phone needed more than five seconds for this start.
    await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible({
      timeout: START_LIMIT,
    })
    expect(cache()).not.toContain('tabiki-exports')
    expect(await page.evaluate(checkExportCleanup)).toBe('ready')
    expect(cache()).not.toContain('tabiki-exports')
  })

  await step('Import the made-up trip', async () => {
    await page.getByRole('button', { name: 'New trip or import' }).click()
    await page.getByRole('button', { name: 'Import a trip' }).click()
    // The list of trips has a file field too, and a slow phone still shows it.
    await page.waitForURL(/\/import/)
    await page.locator('input[type=file]').setInputFiles({
      name: 'portugal-sample.zip',
      mimeType: 'application/zip',
      buffer: zipSample((_name, text) => text),
    })
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.waitForURL(/\/trips\/portugal-sample/)
    await countStops(page)
    // The map loads its pieces first, and the numbers of the day come last.
    await page.waitForTimeout(MAP_MS)
    await picture('2-trip')
  })

  await step('Refuse an address that the app does not know', async () => {
    const blocked = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          document.addEventListener(
            'securitypolicyviolation',
            ({ blockedURI }) => resolve(blockedURI),
            { once: true },
          )
          fetch('https://example.com/').then(
            () => resolve('nothing'),
            () => setTimeout(() => resolve('no rule'), 1000),
          )
        }),
    )
    expect(blocked).toContain('https://example.com')
  })

  await step('Add a Japanese ticket', async () => {
    await openBooking(page)
    await page
      .locator('input[accept*=".pdf"]')
      .setInputFiles(`tests/fixtures/${TICKET}`)
    await expect(
      page.getByRole('button', { name: `Open ${TICKET}` }),
    ).toBeVisible()
    await expect(page.getByText('Ready for offline use.')).toBeVisible({
      timeout: START_LIMIT,
    })
  })

  await step('Save both backups and a ticket in Downloads', () =>
    checkSaves(phone, page, TICKET),
  )

  await step('Start again in flight mode', async () => {
    stopApp()
    await startFlightMode()
    page = await openApp(phone)
    const noSignal = page.getByText(
      'No signal. Tabiki saves everything on this device.',
    )
    await expect(noSignal).toBeVisible({ timeout: START_LIMIT })
    await picture('3-flight-mode')
    flightMode('disable')
    await expect(noSignal).toHaveCount(0, { timeout: START_LIMIT })
    flightMode('enable')
    await expect(noSignal).toBeVisible({ timeout: START_LIMIT })
    // The map has a pin with the same name.
    await page
      .locator('.field-journal')
      .getByRole('button', { name: 'Portugal Sample' })
      .click()
    // Nobody saved the map of this trip.
    await expect(
      page.getByText('Your stops stay on the map without a signal.'),
    ).toBeVisible({ timeout: START_LIMIT })
    await countStops(page)
    await picture('4-trip-in-flight-mode')
  })

  await step('Open the Japanese ticket in flight mode', async () => {
    await openBooking(page)
    await page.getByRole('button', { name: `Open ${TICKET}` }).click()
    await expect
      .poll(() => darkPoints(page), { timeout: START_LIMIT })
      .toBeGreaterThan(DARK_POINTS)
    await picture('5-ticket-in-flight-mode')
  })

  /** The app counts each press, so that none comes twice or late in the next step. */
  let presses = 0
  const back = async () => {
    adb('input', 'keyevent', 'KEYCODE_BACK')
    presses++
    await expect.poll(() => page.evaluate('window.presses')).toBe(presses)
  }

  /** An open keyboard takes the first press, as in each app, also while it closes. */
  const closeKeyboard = async (tabiki: Page) => {
    await tabiki.evaluate('document.activeElement.blur()')
    const isOpen = () =>
      /isOnScreen=true/.test(adb('dumpsys', 'window', 'InputMethod'))
    await expect.poll(isOpen, { timeout: START_LIMIT }).toBe(false)
    await tabiki.waitForTimeout(KEYBOARD_MS)
  }

  await step('Close the ticket with the back button', async () => {
    await page.evaluate(`
      window.presses = 0
      Capacitor.addListener('App', 'backButton', () => window.presses++)`)
    await back()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(new URL(page.url()).pathname).toBe(BOOKING)
    // The app opened on this booking, so no page comes before it.
    await back()
    await expect(page.locator('.field-journal')).toBeVisible()
  })

  await step('Keep the words of a form with the back button', async () => {
    await page
      .locator('.field-journal')
      .getByRole('button', { name: 'Portugal Sample' })
      .click()
    await page.getByRole('button', { name: 'Open all days' }).click()
    await page.locator('[data-item-id]').first().click()
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    const name = page.getByPlaceholder('Name of the stop')
    await name.fill('Half a thought')
    await closeKeyboard(page)
    const question = page.getByText('Leave without saving?')
    await back()
    await expect(question).toBeVisible()
    await back()
    await expect(question).toHaveCount(0)
    await expect(name).toHaveValue('Half a thought')
    await picture('6-form-after-back')
    await back()
    await page.getByRole('button', { name: 'Leave', exact: true }).click()
    await back()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('[data-item-id]')).toHaveCount(STOPS)
  })

  await step('Go back to the list and leave the app', async () => {
    await back()
    await expect(page.locator('.field-journal')).toBeVisible()
    const isInFront = () =>
      new RegExp(`ResumedActivity.*${APP}/`).test(
        adb('dumpsys', 'activity', 'activities'),
      )
    expect(isInFront()).toBe(true)
    // The page sleeps after this press, so it cannot count any more.
    adb('input', 'keyevent', 'KEYCODE_BACK')
    await expect.poll(isInFront).toBe(false)
  })

  const TICKET_FROM_AN_APP = 'from-an-email.pdf'
  /** Gives the file to Tabiki as another app does. */
  const share = (name = TICKET_FROM_AN_APP) => {
    const files = 'content://media/external/file'
    execFileSync('adb', [
      'push',
      'tests/fixtures/ticket.pdf',
      `/sdcard/Download/${name}`,
    ])
    adb(
      'content call --method scan_volume --uri content://media --arg external_primary',
    )
    const found = adb(
      `content query --uri ${files} --projection _id --where "_display_name='${name}'"`,
    )
    const id = /_id=(\d+)/.exec(found)?.[1]
    expect(id, found).toBeDefined()
    adb(
      // A real app gives the right to read with the shared file. This command gives it
      // only for the address after -d.
      `am start -a android.intent.action.SEND -t application/pdf ` +
        `-d ${files}/${id} --eu android.intent.extra.STREAM ${files}/${id} ` +
        `--grant-read-uri-permission -n ${ACTIVITY}`,
    )
  }
  /** Android ends an app in the background and brings it back with its first intent. */
  const endInTheBackground = async () => {
    adb('input', 'keyevent', 'KEYCODE_HOME')
    await page.waitForTimeout(SCREEN_MS)
    adb('am', 'kill', APP)
    await expect.poll(() => adb(`pidof ${APP} || true`).trim()).toBe('')
  }
  const whichBooking = () =>
    page.getByRole('heading', { name: 'Which booking gets this file?' })

  await step('Take a ticket from another app into a booking', async () => {
    // The app went away in the step before.
    page = await openApp(phone)
    await openBooking(page)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByLabel('Booking code').fill('HALFACODE')
    // Only the ordinary shell can give the app permission to read the ticket.
    expect(adb('id', '-u').trim()).toBe('2000')
    share()
    page = await openApp(phone)
    // The changed form asks first, and the file waits as long as the person writes.
    await page.getByRole('button', { name: 'Keep writing' }).click()
    await expect(page.getByLabel('Booking code')).toHaveValue('HALFACODE')
    await expect(page.getByText('Tabiki did not save it yet.')).toBeVisible()
    await page.waitForTimeout(SCREEN_MS)
    await picture('6-a-file-waits')
    await page.getByRole('button', { name: 'Choose the booking' }).click()
    await page.getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(whichBooking()).toBeVisible({ timeout: START_LIMIT })
    // The virtual phone shows the page some seconds after the page itself is ready.
    await page.waitForTimeout(SCREEN_MS)
    await picture('6-which-booking')
    // The flight leaves on the evening before the first day of the trip.
    await page
      .getByRole('button', { name: /Flight to Lisbon.*Sun 9 May, 23:50/ })
      .click()
    await expect(
      page.getByRole('button', { name: `Open ${TICKET_FROM_AN_APP}` }),
    ).toBeVisible({ timeout: START_LIMIT })
    await expect(page.getByText('Tabiki did not save it yet.')).toHaveCount(0)
  })

  await step('Say it when the app closes while a file waits', async () => {
    // The step before ended with a save. The note about that ticket can still be there.
    stopApp()
    page = await openApp(phone)
    await expect(page.getByText('Tabiki closed while')).toHaveCount(0)
    stopApp()
    share()
    page = await openApp(phone)
    await expect(whichBooking()).toBeVisible({ timeout: START_LIMIT })
    await page.waitForTimeout(NOTE_MS)
    stopApp()
    page = await openApp(phone)
    const closed = page.getByText(
      `Tabiki closed while ${TICKET_FROM_AN_APP} waited for a booking.`,
    )
    await expect(closed).toBeVisible({ timeout: START_LIMIT })
    await page.waitForTimeout(SCREEN_MS)
    await picture('6-a-file-is-lost')
    await page.getByRole('button', { name: 'OK', exact: true }).click()
    await expect(closed).toHaveCount(0)
    // If the app ends before the phone wrote this tap to its disk, the line comes again.
    await page.waitForTimeout(NOTE_MS)
  })

  await step('Take a file only one time', async () => {
    const name = 'saved-one-time.pdf'
    stopApp()
    share(name)
    page = await openApp(phone)
    await page.getByRole('button', { name: /Sample House Lisbon/ }).click()
    await expect(
      page.getByRole('button', { name: `Open ${name}` }),
    ).toBeVisible({
      timeout: START_LIMIT,
    })
    await endInTheBackground()
    page = await openApp(phone)
    await page.waitForTimeout(SCREEN_MS)
    await expect(whichBooking()).toHaveCount(0)
    await expect(page.getByText('Tabiki did not save it yet.')).toHaveCount(0)
    await expect(page.getByText('Tabiki closed while')).toHaveCount(0)
    // Another file comes after such an end, together with the first intent.
    await endInTheBackground()
    share('second-email.pdf')
    page = await openApp(phone)
    await expect(whichBooking()).toBeVisible({ timeout: START_LIMIT })
    await expect(page.getByText('second-email.pdf')).toBeVisible()
    await page.getByRole('button', { name: 'Do not keep this file' }).click()
    await expect(whichBooking()).toHaveCount(0)
  })

  await step('Keep the clock readable on both papers', async () => {
    page = await openApp(phone)
    await page.getByRole('link', { name: 'Settings' }).click()
    // The phone itself is on day now, so one of the two differs from it.
    for (const theme of ['Dark', 'Light']) {
      await page.getByText(theme, { exact: true }).click()
      const hasDarkClock = () =>
        /apr=[A-Z_ ]*LIGHT_STATUS_BARS/.test(adb('dumpsys', 'window', APP))
      await expect.poll(hasDarkClock).toBe(theme === 'Light')
      await expect.poll(() => hasOnePaper(page)).toBe(true)
      await picture(`7-settings-${theme.toLowerCase()}`)
    }
  })

  await step('Read the licences in flight mode', async () => {
    await expect(
      page.getByText('No signal. Tabiki saves everything on this device.'),
    ).toBeVisible()
    await page.getByRole('link', { name: 'Open source licences' }).click()
    const rows = page.locator('summary')
    await expect(rows.filter({ hasText: '@vue/runtime-dom' })).toHaveCount(1, {
      timeout: START_LIMIT,
    })
    await expect(rows.filter({ hasText: '@capacitor/android' })).toHaveCount(1)
    await page.waitForTimeout(SCREEN_MS)
    await picture('8-licences')
    // The web copy of SQLite can have a different version.
    await page.getByRole('searchbox').fill('3.50.1')
    await closeKeyboard(page)
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('SQLite')
    await expect(rows).toContainText('3.50.1')
    await expect(rows).toContainText('Public domain')
    await rows.click()
    await expect(page.getByText(/The authors of SQLite/)).toBeVisible()
    await page.waitForTimeout(SCREEN_MS)
    await picture('8-licence-open')
    await page.getByRole('button', { name: 'Back to Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  })

  await step(
    'Cancel a photo and keep the next one after a restart',
    async () => {
      await openBooking(page)
      const files = page.locator('[data-file-row]')
      const takePhoto = page.getByRole('button', { name: 'Take photo' })
      const limit = { timeout: START_LIMIT }
      const folder = `/sdcard/Android/data/${APP}/files/Pictures`
      const pictures = () => adb('su', '0', 'ls', '-1', folder).trim()
      // The flight already has the Japanese ticket and the file from an email.
      await expect(files).toHaveCount(2, limit)
      // The camera has its own window. Wait for its buttons on the phone.
      const shutter = {
        res: 'com.android.camera2:id/shutter_button',
        enabled: true,
      }
      // The native answer also reaches a web view that has no cancel event.
      await page.evaluate(() => {
        window.addEventListener(
          'tabikiFileCancelled',
          () => {
            document.documentElement.dataset.fileCancelled = 'yes'
          },
          { once: true },
        )
      })
      await takePhoto.click()
      await phone.wait(shutter, limit)
      await expect.poll(pictures, limit).toMatch(/^JPEG_.*\.jpg$/)
      await picture('9-camera')
      adb('input', 'keyevent', 'KEYCODE_BACK')
      await phone.wait({ pkg: APP }, limit)
      await expect(page.locator('html')).toHaveAttribute(
        'data-file-cancelled',
        'yes',
        limit,
      )
      await expect.poll(pictures, limit).toBe('')
      await expect(files).toHaveCount(2, limit)
      await expect(
        page.getByText('Tabiki could not save the file'),
      ).toHaveCount(0)

      await takePhoto.click()
      await phone.wait(shutter, limit)
      await expect.poll(pictures, limit).toMatch(/^JPEG_.*\.jpg$/)
      await phone.tap(shutter, limit)
      await phone.tap(
        { res: 'com.android.camera2:id/done_button', enabled: true },
        limit,
      )
      await expect(files).toHaveCount(3, limit)
      await expect.poll(pictures, limit).toBe('')
      // The row can join the name and the size as "photo.jpg42 KB".
      // The button has the name alone, even before the small picture loads.
      const row = files.filter({
        has: page.getByRole('button', { name: /^Open .+\.jpe?g$/i }),
      })
      await expect(row).toHaveCount(1, limit)
      await row.scrollIntoViewIfNeeded()
      const filename = await row
        .getByRole('img')
        .evaluate(async (image: HTMLImageElement) => {
          await image.decode()
          return image.alt
        })
      await page.waitForTimeout(SCREEN_MS)
      await picture('9-booking-photo')

      stopApp()
      // A stop during the save can leave a camera file. Leave the other picture alone.
      adb(
        'su',
        '0',
        'touch',
        folder + '/JPEG_20270101_120000_123.jpg',
        folder + '/keep.jpg',
      )
      page = await openApp(phone)
      await expect.poll(pictures, limit).toBe('keep.jpg')
      await openBooking(page)
      await page
        .getByRole('button', { name: `Open ${filename}`, exact: true })
        .click()
      const photo = page
        .getByRole('dialog')
        .getByRole('img', { name: filename })
      await photo.evaluate((image: HTMLImageElement) => image.decode())
      await expect(photo).toBeVisible(limit)
      await page.waitForTimeout(SCREEN_MS)
      await picture('9-photo-after-restart')
      await page.getByRole('button', { name: 'Close', exact: true }).click()
      await page.getByRole('link', { name: 'Settings' }).click()
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible(
        limit,
      )
    },
  )

  await step(
    'Give the Android share menu one report in flight mode',
    async () => {
      await page.getByRole('button', { name: 'Make a report' }).click()
      const preview = page.getByRole('region', { name: 'Report file' })
      await expect(preview).toContainText('Stops: 40', { timeout: START_LIMIT })
      const shown = await preview.textContent()
      expect(shown).not.toMatch(/Portugal|Lisbon|EXAMPLE1|ticket\.pdf/)
      await page.getByRole('button', { name: 'Share the report' }).click()
      await expect
        .poll(
          () =>
            /ResumedActivity.*ChooserActivity/.test(
              adb('dumpsys', 'activity', 'activities'),
            ),
          { timeout: START_LIMIT },
        )
        .toBe(true)
      const cache = `/data/data/${APP}/cache/tabiki-reports`
      const file = adb('su', '0', 'find', cache, '-type', 'f').trim()
      expect(file.startsWith(cache + '/')).toBe(true)
      expect(file.slice(cache.length)).toMatch(
        /^\/[\da-f-]+\/tabiki-report\.txt$/,
      )
      expect(adb('su', '0', 'cat', file)).toBe(shown)
      await page.waitForTimeout(SCREEN_MS)
      await picture('8-report-menu')
      adb('input', 'keyevent', 'KEYCODE_BACK')

      const folder = file.slice(0, file.lastIndexOf('/'))
      adb('su', '0', 'chmod', '500', folder)
      try {
        await page.evaluate(checkReportCleanup)
        expect(adb('su', '0', 'ls', `/data/data/${APP}/cache`)).not.toContain(
          'tabiki-exports',
        )
      } finally {
        adb('su', '0', 'chmod', '700', folder)
      }
    },
  )
} catch (error) {
  // This picture must show a window of Android too.
  await phone.screenshot({ path: `${OUT}/fault.png` }).catch(() => undefined)
  throw error
} finally {
  await closeWithDriver(phone)
}
