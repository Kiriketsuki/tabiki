import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { failFrame } from '@test/helpers/fail-frame'
import {
  importSample,
  previewSample,
  stubNetwork,
} from '@test/helpers/real-database'

test.use({ viewport: { width: 390, height: 664 }, serviceWorkers: 'block' })

test('a person can try again, save a backup and delete trips without the frame', async ({
  page,
  browserName,
}) => {
  await stubNetwork(page)
  await importSample(page)
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'canShare', { value: () => false }),
  )
  await failFrame(page)
  await page.goto('/settings')
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  try {
    await expect(button('Back up everything')).toBeVisible()
  } finally {
    await page.screenshot({ path: `pictures/frame-${browserName}.png` })
  }
  const message = page.getByRole('heading', {
    name: 'Tabiki could not open this page.',
  })
  await expect(message).toBeVisible()
  await expect(
    page.getByText('Your trips are still on this device.'),
  ).toBeVisible()
  await expect(page.getByText('Sample frame error')).toHaveCount(0)
  await expect(
    page.getByText('Tabiki stops your links for a group first', {
      exact: false,
    }),
  ).toBeVisible()
  const reload = page.waitForEvent('load')
  await button('Try again').click()
  await reload
  await expect(message).toBeVisible()

  await button('Delete all trips').click()
  await button('Keep my trips').click()
  const download = page.waitForEvent('download')
  await button('Back up everything').click()
  const files = unzipSync(readFileSync(await (await download).path()))
  const records = strFromU8(files['portugal-sample.trkip/records.json'])
  expect(JSON.parse(records)).toMatchObject({ trip: { id: 'portugal-sample' } })

  await button('Delete all trips').click()
  await button('Delete all trips').click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('No trips yet.')).toBeVisible()
})

test('a stop shows the lines of a note from a trip file', async ({
  page,
  browserName,
}) => {
  await stubNetwork(page)
  await importSample(page, (name, text) =>
    name === 'day-1.trkip'
      ? text.replace(
          'id: metro-to-hotel',
          'id: metro-to-hotel\n    notes: [Exit left, Platform 2]',
        )
      : text,
  )
  await page.getByRole('button', { name: 'Open all days' }).click()
  await page.getByRole('button', { name: /Metro to the hotel/ }).click()
  const note = page.getByRole('dialog').locator('.paper-note')
  try {
    await expect(note).toHaveText('Exit left\nPlatform 2')
    await note.scrollIntoViewIfNeeded()
  } finally {
    await page.screenshot({ path: `pictures/stop-note-${browserName}.png` })
  }
})

test('the preview names the booking and the note it will skip', async ({
  page,
  browserName,
}) => {
  await stubNetwork(page)
  await previewSample(page, (name, text) =>
    name === 'trip.trkip'
      ? text.replace('EXAMPLE2', 'EXAMPLE2\n    notes: [First, {by: Window}]')
      : text,
  )
  await expect(
    page.getByRole('button', { name: 'Import', exact: true }),
  ).toBeEnabled()
  const summary = page.getByRole('button', { name: /thing to check/ })
  try {
    await expect(summary).toBeVisible()
    await summary.click()
    await expect(
      page.getByText(
        'Tabiki will skip line 2 in the notes for "Sample House Lisbon".',
      ),
    ).toBeVisible()
  } finally {
    await page.screenshot({ path: `pictures/booking-note-${browserName}.png` })
  }
})
