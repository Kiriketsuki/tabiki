import { readFileSync } from 'node:fs'
import pdfjs from 'pdfjs-dist/package.json' with { type: 'json' }
import { expect, test, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { restoreTicket, triedTwice } from '@test/helpers/restore-ticket'

const booking = '/trips/portugal-sample/bookings/sample-flight-out'

test('open the first ticket offline, zoom, turn the page and return to the booking', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await restoreTicket(page, 'ticket.pdf')
  const viewer = /\/(?:PdfTicket|pdf-ticket|pdf\.(?:worker\.)?min)-[^/]+\.m?js/
  const resources = () =>
    page.evaluate(() =>
      performance.getEntriesByType('resource').map((entry) => entry.name),
    )
  // The phone got the viewer with the ticket. A page opens it only for a ticket.
  await context.setOffline(true)
  await page.goto(booking)
  const open = page.getByRole('button', { name: 'Open ticket.pdf' })
  await expect(open).toBeVisible()
  expect((await resources()).some((url) => viewer.test(url))).toBe(false)
  await open.click()
  const dialog = page.getByRole('dialog')
  const canvas = dialog.locator('canvas')
  const pixel = () =>
    canvas.evaluate((el: HTMLCanvasElement) =>
      Array.from(
        el.getContext('2d')!.getImageData(el.width / 2, el.height / 2, 1, 1)
          .data,
      ),
    )
  await expect.poll(pixel).toEqual([255, 0, 0, 255])
  expect((await resources()).some((url) => viewer.test(url))).toBe(true)
  const width = await canvas.evaluate((el) => el.clientWidth)
  expect(width).toBe(
    await canvas.evaluate((el) => el.parentElement!.clientWidth),
  )
  await canvas.evaluate((el) => {
    function pinch(type: string, distance: number) {
      const event = new Event(type, { bubbles: true, cancelable: true })
      const touches = distance
        ? [
            { clientX: 180 - distance, clientY: 220 },
            { clientX: 180 + distance, clientY: 220 },
          ]
        : []
      Object.defineProperty(event, 'touches', { value: touches })
      el.dispatchEvent(event)
    }
    pinch('touchstart', 30)
    pinch('touchmove', 60)
    pinch('touchend', 0)
  })
  await expect
    .poll(() => canvas.evaluate((el) => el.clientWidth))
    .toBe(width * 2)
  await dialog.getByRole('button', { name: 'Next page' }).click()
  await expect.poll(pixel).toEqual([0, 0, 255, 255])
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(open).toBeVisible()
  await expect(page).toHaveURL(new RegExp(booking + '$'))
})

test('opens a ticket by hand after the last automatic try', async ({
  page,
  browserName,
}) => {
  await restoreTicket(page, 'ticket.pdf')
  await triedTwice(page)
  await page.goto(booking)
  await expect(
    page.getByText(/PDF saved\.|Ready for offline use\./),
  ).toBeVisible()
  await page.locator('.booking-files').screenshot({
    path: `pictures/tries-${browserName}.png`,
  })
  await expect(page.getByText('PDF saved.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Open ticket.pdf' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('1 of 2')).toBeVisible()
  await expect(dialog.locator('canvas')).toBeVisible()
})

/** Takes away what Chrome 111 lacks, in the page and in the worker of the viewer. */
function forgetYoungFunctions(): void {
  const forget =
    'delete Promise.withResolvers; delete ArrayBuffer.prototype.transferToFixedLength;'
  Reflect.deleteProperty(Promise, 'withResolvers')
  Reflect.deleteProperty(ArrayBuffer.prototype, 'transferToFixedLength')
  const NewWorker = window.Worker
  window.Worker = class extends NewWorker {
    constructor(address: string | URL, options?: WorkerOptions) {
      const { href, pathname } = new URL(address, location.href)
      const code = `${forget} await import(${JSON.stringify(href)})`
      const blob = new Blob([code], { type: 'text/javascript' })
      super(
        /pdf\.worker/.test(pathname) ? URL.createObjectURL(blob) : address,
        options,
      )
    }
  }
}

test('a ticket opens in the oldest browser that can start Tabiki', async ({
  page,
}) => {
  const messages: string[] = []
  page.on('console', (message) => messages.push(message.text()))
  await page.addInitScript(forgetYoungFunctions)
  await restoreTicket(page, 'helvetica.pdf')
  await page.goto(booking)
  await page.getByRole('button', { name: 'Open ticket.pdf' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('1 of 1')).toBeVisible()
  await expect(dialog.getByRole('status')).toHaveCount(0)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  // Without its worker, the viewer works in the page. The test then proves only half.
  expect(messages.filter((text) => text.includes('fake worker'))).toEqual([])
})

test('a locked ticket explains the problem and keeps the original download', async ({
  page,
}) => {
  await restoreTicket(page, 'locked-ticket.pdf')
  await page.goto(booking)
  await page.getByRole('button', { name: 'Open ticket.pdf' }).click()
  await expect(page.getByRole('alert')).toContainText('password')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download ticket.pdf' }).click()
  expect(readFileSync(await (await download).path())).toEqual(
    readFileSync('tests/fixtures/locked-ticket.pdf'),
  )
})

// These sample tickets contain no fonts. Both Japanese tickets say 日本.
// The image ticket has a blue square that requires the JPEG 2000 decoder.
test.describe('ticket resources', () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 664 },
    deviceScaleFactor: 3,
  })

  const warning =
    'Some text of this file may be missing. Download it to see all.'

  async function resources(page: Page) {
    return page.evaluate(async () => {
      const cache = await caches.open('tabiki-pdf')
      return (await cache.keys()).map((key) => key.url.split('/').at(-1)).sort()
    })
  }

  async function ticketPixels(page: Page) {
    return page
      .getByRole('dialog')
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement) => {
        const { width, height } = canvas
        const data = canvas
          .getContext('2d')!
          .getImageData(0, 0, width, height).data
        let left = 0,
          right = 0,
          blue = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 80 || data[i + 3] < 200) continue
          if (data[i + 2] > 180) blue++
          else if ((i / 4) % width < width / 2) left++
          else right++
        }
        return { left, right, blue, width }
      })
  }

  for (const [name, resource] of [
    ['90ms-RKSJ-H', '90ms-RKSJ-H.bcmap'],
    ['UniJIS-UTF16-H', 'UniJIS-UTF16-H.bcmap'],
    ['helvetica', 'LiberationSans-Regular.ttf'],
    ['jpeg2000', 'openjpeg.wasm'],
  ]) {
    test(`prepares ${name} before the first offline tap`, async ({
      page,
      context,
    }) => {
      await restoreTicket(page, 'ticket.pdf')
      await page.goto(booking)
      const initialFiles = await page.evaluate(async () => {
        const files = await Promise.all(
          (await caches.keys()).map(async (name) =>
            (await caches.open(name)).keys(),
          ),
        )
        return files
          .flat()
          .filter((file) => file.url.includes('/pdfjs/'))
          .map((file) => file.url)
      })
      expect(initialFiles).toEqual([])
      await page
        .locator('input[accept*=".pdf"]')
        .setInputFiles('tests/fixtures/' + name + '.pdf')
      await expect(page.getByText('Ready for offline use.')).toHaveCount(2)
      const expected = [resource]
      if (resource.endsWith('.bcmap')) expected.push('Adobe-Japan1-UCS2.bcmap')
      expect(await resources(page)).toEqual(expected.sort())
      await context.setOffline(true)
      await page.reload()
      await page.getByRole('button', { name: 'Open ' + name + '.pdf' }).tap()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByText('1 of 1')).toBeVisible()
      await expect(dialog.getByRole('status')).toHaveCount(0)
      await expect(dialog.getByRole('alert')).toHaveCount(0)
      const pixels = await ticketPixels(page)
      expect(pixels.width).toBe(390 * 3)
      if (name === 'jpeg2000') expect(pixels.blue).toBeGreaterThan(10000)
      else {
        expect(pixels.left).toBeGreaterThan(1000)
        expect(pixels.right).toBeGreaterThan(1000)
      }
    })
  }

  test('waits for the image decoder when a person opens a ticket early', async ({
    page,
  }) => {
    await restoreTicket(page, 'jpeg2000.pdf')
    await page.addInitScript(() => {
      const fetchFile = window.fetch.bind(window)
      const released = new Promise<void>((resolve) =>
        window.addEventListener('release-decoder', () => resolve(), {
          once: true,
        }),
      )
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.endsWith('/openjpeg.wasm')) {
          document.documentElement.dataset.decoder = 'loading'
          await released
        }
        return fetchFile(input, init)
      }
    })
    await page.goto(booking)
    await expect(page.locator('html')).toHaveAttribute(
      'data-decoder',
      'loading',
    )
    await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('1 of 1')).toBeVisible()
    await expect(dialog.getByRole('status')).toBeVisible()
    await expect(page.getByText('Preparing PDF for offline use.')).toHaveCount(
      1,
    )
    await expect(page.getByText('Ready for offline use.')).toHaveCount(0)
    await page.evaluate(() =>
      window.dispatchEvent(new Event('release-decoder')),
    )
    await expect(page.getByText('Ready for offline use.')).toHaveCount(1)
    expect(await resources(page)).toEqual(['openjpeg.wasm'])
    await expect(dialog.getByRole('status')).toHaveCount(0)
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    const { blue } = await ticketPixels(page)
    expect(blue).toBeGreaterThan(10000)
  })

  async function seedOldMap(page: Page) {
    await page.evaluate(async () => {
      const cache = await caches.open('tabiki-pdf')
      await cache.put(
        '/assets/pdfjs/0.0.1/cmaps/UniJIS-UTF16-H.bcmap',
        new Response('obsolete'),
      )
    })
  }

  test('updates an existing ticket when the booking opens online', async ({
    page,
    context,
  }) => {
    await restoreTicket(page, 'UniJIS-UTF16-H.pdf')
    await seedOldMap(page)
    await page.goto(booking)
    await expect(page.getByText('Ready for offline use.')).toBeVisible()
    const paths = await page.evaluate(async () => {
      const cache = await caches.open('tabiki-pdf')
      return (await cache.keys()).map((key) => new URL(key.url).pathname).sort()
    })
    expect(paths).toEqual([
      `/assets/pdfjs/${pdfjs.version}/cmaps/Adobe-Japan1-UCS2.bcmap`,
      `/assets/pdfjs/${pdfjs.version}/cmaps/UniJIS-UTF16-H.bcmap`,
    ])
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('1 of 1')).toBeVisible()
    await expect(dialog.getByRole('status')).toHaveCount(0)
    await expect(dialog.getByRole('alert')).toHaveCount(0)
  })

  test('warns when a Japanese map request fails online', async ({ page }) => {
    await restoreTicket(page, '90ms-RKSJ-H.pdf')
    await seedOldMap(page)
    // WebKit can send requests through the service worker before Playwright sees them.
    await page.addInitScript(() => {
      const fetchFile = window.fetch.bind(window)
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.endsWith('.bcmap'))
          return Promise.resolve(new Response(null, { status: 404 }))
        return fetchFile(input, init)
      }
    })
    await page.goto(booking)
    await expect(page.getByText('PDF saved.', { exact: false })).toBeVisible()
    expect(await resources(page)).toEqual(['UniJIS-UTF16-H.bcmap'])
    await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
      warning,
    )
  })

  test('rejects a web page in place of a Japanese map', async ({ page }) => {
    await restoreTicket(page, 'UniJIS-UTF16-H.pdf')
    await page.addInitScript(() => {
      const fetchFile = window.fetch.bind(window)
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        return url.endsWith('.bcmap')
          ? Promise.resolve(new Response('<!doctype html><title>Tabiki'))
          : fetchFile(input, init)
      }
    })
    await page.goto(booking)
    await expect(page.getByText('PDF saved.', { exact: false })).toBeVisible()
    expect(await resources(page)).toEqual([])
    await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
      warning,
    )
  })

  // The live site compresses each map and calls it text/html. A test server that
  // answers in another way hides a fault that every phone sees.
  test('gets the Japanese map as the live site sends it', async ({
    request,
  }) => {
    const map = await request.get(
      `/assets/pdfjs/${pdfjs.version}/cmaps/UniJIS-UTF16-H.bcmap`,
    )
    expect(map.headers()['content-type']).toBe('text/html; charset=UTF-8')
    expect(map.headers()['content-encoding']).toBe('gzip')
  })

  test('warns for white text on white paper and accepts an empty page', async ({
    page,
  }) => {
    await restoreTicket(page, 'white-ticket.pdf')
    await page.goto(booking)
    await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('alert')).toHaveText(warning)
    await dialog.getByRole('button', { name: 'Next page' }).tap()
    await expect(dialog.getByText('2 of 2')).toBeVisible()
    await expect(dialog.getByRole('status')).toHaveCount(0)
    await expect(dialog.getByRole('alert')).toHaveCount(0)
  })

  test('keeps the download when a Japanese map is missing offline', async ({
    page,
    context,
  }) => {
    await restoreTicket(page, '90ms-RKSJ-H.pdf')
    await context.setOffline(true)
    await page.goto(booking)
    await page.getByRole('button', { name: 'Open ticket.pdf' }).tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('alert')).toHaveText(warning)
    const download = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Download ticket.pdf' }).tap()
    expect(readFileSync(await (await download).path())).toEqual(
      readFileSync('tests/fixtures/90ms-RKSJ-H.pdf'),
    )
  })
})

// A person saves the map before a flight and never opens the bookings.
test('gets the font maps of 30 tickets before it says Ready for flight mode', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  await page.clock.setFixedTime(new Date('2027-05-09T12:00:00Z'))
  await page.route(/^https:\/\/tiles\.openfreemap\.org\//, (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*' }
    const url = route.request().url()
    if (url.includes('/styles/'))
      return route.fulfill({
        headers,
        json: { version: 8, sources: {}, layers: [] },
      })
    if (url.endsWith('/planet'))
      return route.fulfill({
        headers,
        json: { tiles: [url + '/20261220_080001_pt/{z}/{x}/{y}.pbf'] },
      })
    if (route.request().method() === 'HEAD')
      return route.fulfill({ headers: { ...headers, 'Content-Length': '2' } })
    return route.fulfill({ headers, body: Buffer.from([26, 0]) })
  })
  const { backup, files, sql } = await sampleDevice()
  const bytes = readFileSync('tests/fixtures/UniJIS-UTF16-H.pdf')
  const add = sql.prepare(
    `INSERT INTO booking_attachments VALUES
     (?, 'sample-hotel-porto', 'document', ?, 'application/pdf', ?, NULL, ?, '2027-01-01')`,
  )
  sql.exec('DELETE FROM booking_attachments')
  files.clear()
  for (let index = 1; index <= 30; index++) {
    const path = `sample-hotel-porto/japan-${index}.pdf`
    add.run(`japan-${index}`, `japan-${index}.pdf`, path, bytes.length)
    files.set(path, new Blob([new Uint8Array(bytes)]))
  }
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await backup.create()),
  })
  // WebKit opens the store again for each step of a file, so 30 files take 6 seconds.
  await expect(page.getByRole('status')).toContainText('restored 2 trips', {
    timeout: 20_000,
  })

  await page.goto('/trips/portugal-sample')
  await page.getByRole('button', { name: /^Save the map/ }).click()
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await panel.getByRole('button', { name: 'Save map', exact: true }).click()
  await expect(panel).toContainText('Map saved', { timeout: 60_000 })
  await expect(panel).toContainText('Ready for flight mode', {
    timeout: 30_000,
  })

  // With a route, Firefox in Playwright skips the service worker.
  await page.unrouteAll()
  await context.setOffline(true)
  await page.goto('/trips/portugal-sample/bookings/sample-hotel-porto')
  await page.getByRole('button', { name: 'Open japan-30.pdf' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('1 of 1')).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
})

// A person restores a trip, never opens a booking and never saves the map.
test('gets the font maps of the open trip by itself', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000)
  await restoreTicket(page, 'UniJIS-UTF16-H.pdf')
  await page.goto('/trips/portugal-sample')
  const maps = () =>
    page.evaluate(
      async () => (await (await caches.open('tabiki-pdf')).keys()).length,
    )
  await expect.poll(maps, { timeout: 30_000 }).toBe(2)
  // The person learns nothing about it, because everything went well.
  await expect(page.getByText(/Preparing|empty page|offline use/)).toHaveCount(
    0,
  )

  await context.setOffline(true)
  await page.goto(booking)
  await page.getByRole('button', { name: 'Open ticket.pdf' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('1 of 1')).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
})
