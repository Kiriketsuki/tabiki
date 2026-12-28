import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { stubNetwork, zipSample } from '@test/helpers/real-database'

test('a smaller trip opens after a size warning on a phone', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await stubNetwork(page)
  await page.addInitScript(() => {
    localStorage.setItem('tabiki:told-works-without-signal', '1')
  })
  await page.goto('/import')
  const picker = page.locator('input[type=file]')
  // Give the browser a size without a large file. Decide before the first read.
  await picker.evaluate(
    (element, text) => {
      const input = element as HTMLInputElement
      const files = new DataTransfer()
      files.items.add(new File([text], 'trip.trkip'))
      input.files = files.files
      Object.defineProperty(input.files[0], 'size', { value: 20_000_001 })
      input.dispatchEvent(new Event('change', { bubbles: true }))
    },
    readFileSync('tests/fixtures/portugal-sample/trip.trkip', 'utf8'),
  )
  const warning = page.getByRole('alert')
  const save = page.getByRole('button', { name: 'Import', exact: true })
  await expect(warning.or(save).first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: `pictures/trip-size-${browserName}.png`,
    animations: 'disabled',
  })
  await expect(warning).toContainText(
    'This trip is too large for Tabiki. Its trip files have more than 20 MB.',
  )
  await expect(save).toHaveCount(0)

  await picker.setInputFiles({
    name: 'dates.zip',
    mimeType: 'application/zip',
    buffer: zipSample((name, text) =>
      name === 'trip.trkip' ? text.replace('2027-05-16', '2030-05-16') : text,
    ),
  })
  await expect(warning).toHaveText(
    'This trip is too long for Tabiki. It has more than 1,000 days. Look at the year of its dates.',
  )
  await expect(save).toHaveCount(0)
  await page.screenshot({
    path: `pictures/trip-dates-${browserName}.png`,
    animations: 'disabled',
  })

  await picker.setInputFiles({
    name: 'portugal.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  await expect(save).toBeEnabled()
  await expect(warning).toHaveCount(0)
  await save.click()
  await expect(page).toHaveURL(/\/trips\/portugal-sample$/)
})
