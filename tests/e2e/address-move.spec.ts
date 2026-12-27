/** Issue 313: a planner moves all trips from the old address of Tabiki to a new one. */
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { openStoredDatabase, stubNetwork } from '@test/helpers/real-database'
import { unpackBackup } from '@/domains/trip-data/adapters/backup-archive'

// The offline copy would answer in place of the changed page.
test.use({ serviceWorkers: 'block' })

const BOOKING = '/trips/portugal-sample/bookings/sample-flight-out'

/** The second server of playwright.config.ts. */
const newAddressFor = (old: string): string => {
  const { protocol, hostname, port } = new URL(old)
  return `${protocol}//${hostname}:${Number(port) + 1}`
}

/** Starts the move, as the build does with VITE_NEW_ADDRESS. */
async function startMove(page: Page, address: string): Promise<void> {
  await page.context().route(
    ({ hostname }) => hostname === '127.0.0.1',
    async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback()
      const response = await route.fetch()
      const tag = `<head><meta name="tabiki-new-address" content="${address}">`
      const body = (await response.text()).replace('<head>', tag)
      await route.fulfill({ response, body })
    },
  )
}

async function prepare(page: Page): Promise<void> {
  await stubNetwork(page)
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'canShare', { value: () => false }),
  )
}

async function restore(page: Page, archive: Uint8Array): Promise<void> {
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'tabiki.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(archive),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
}

async function backUp(page: Page): Promise<Buffer> {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up everything' }).click()
  return readFileSync(await (await download).path())
}

/** All records of the trips. The date of a trip changes with the restore. */
async function readRecords(page: Page, file: string) {
  const sql = await openStoredDatabase(page, file)
  try {
    const read = (table: string) =>
      sql.prepare(`SELECT * FROM ${table} ORDER BY id`).all()
    return {
      trips: read('trips').map((row) => ({ ...row, updated_at: '' })),
      days: read('days'),
      items: read('items'),
      bookings: read('bookings'),
    }
  } finally {
    sql.close()
  }
}

test('moves the made-up trip with its ticket and warns about a later change', async ({
  page,
  baseURL,
}, info) => {
  const address = newAddressFor(baseURL!)
  const name = new URL(address).host
  await prepare(page)
  const { backup, files, sql } = await sampleDevice()
  await page.goto('/settings')
  await restore(page, await backup.create())
  sql.close()

  await startMove(page, address)
  await page.goto('/')
  const notice = page.getByRole('region', { name: 'New address' })
  await expect(notice).toContainText(`Tabiki moved to ${name}.`)
  await expect(notice).toContainText('Your trips do not move by themselves.')
  await expect(notice.getByRole('link')).toHaveCount(0)
  await notice.getByRole('button', { name: 'Go to the backup' }).click()
  const archive = await backUp(page)
  await expect(notice).toContainText('Restore your backup there')
  const before = await readRecords(page, info.outputPath('old.db'))

  await notice.getByRole('link', { name: `Open ${name}` }).click()
  await page.waitForURL(`${address}/`)
  await expect(notice).toContainText('Did you use Tabiki at its old address?')
  await notice.getByRole('button', { name: 'Restore a backup' }).click()
  await restore(page, archive)
  expect(await readRecords(page, info.outputPath('new.db'))).toEqual(before)

  await page.goto(address)
  await expect(
    page.getByRole('button', { name: 'Portugal Sample on the map' }),
  ).toBeAttached()
  await expect(notice).toHaveCount(0)
  await page.goto(address + BOOKING)
  await expect(page.getByText('ticket.pdf')).toBeVisible()
  await page.goto(address + '/settings')
  const { attachments } = await unpackBackup(await backUp(page))
  for (const [path, file] of files) {
    const saved = [...attachments].find(([key]) =>
      key.endsWith(path.split('/')[1]),
    )
    expect(saved?.[1]).toEqual(new Uint8Array(await file.arrayBuffer()))
  }

  // The person goes on at the old address by mistake.
  await page.goto('/')
  await expect(notice).toContainText('A change that you make here stays here.')
  await page.goto(BOOKING)
  await page.locator('input[capture]').setInputFiles({
    name: 'lisbon.png',
    mimeType: 'image/png',
    buffer: readFileSync('public/icons/icon-192x192.png'),
  })
  await expect(page.getByText('lisbon.png')).toBeVisible()
  await page.goto('/')
  await expect(notice.getByRole('alert')).toContainText(
    'Your last backup does not have the last changes of: Portugal Sample.',
  )
})

test('a link of the group goes to the new address before the app loads', async ({
  page,
  baseURL,
}) => {
  const address = newAddressFor(baseURL!)
  await prepare(page)
  await startMove(page, address)
  const secret = 'a'.repeat(43)
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await page.goto(`/s#${secret}`)
  await page.waitForURL(`${address}/s#${secret}`)
  await expect(
    page.getByRole('heading', {
      name: /shared a trip with you|cannot open shared trips yet/,
    }),
  ).toBeVisible()
  const oldFiles = asked.filter((url) => url.startsWith(baseURL!))
  expect(oldFiles.filter((url) => url.endsWith('.wasm'))).toEqual([])
})

test('the offer goes away for a person with no trips to move', async ({
  page,
  baseURL,
}) => {
  const address = newAddressFor(baseURL!)
  await prepare(page)
  await startMove(page, address)
  await page.goto(address)
  const notice = page.getByRole('region', { name: 'New address' })
  await notice.getByRole('button', { name: 'I have no trips to move' }).click()
  await expect(notice).toHaveCount(0)
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'New trip or import' }),
  ).toBeVisible()
  await expect(notice).toHaveCount(0)
})

test('shows nothing without a new address', async ({ page }) => {
  await prepare(page)
  for (const path of ['/', '/settings']) {
    await page.goto(path)
    await expect(
      page.getByRole('button', { name: 'New trip or import' }),
    ).toBeVisible()
    await expect(page.getByText('Tabiki moved')).toHaveCount(0)
    await expect(page.getByText('old address')).toHaveCount(0)
  }
})
