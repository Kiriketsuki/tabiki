import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'

// The tab "Folder" needs a mouse.
test.use({ hasTouch: false })

test('all four choices fit at twice the text size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/import')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const ways = page.getByRole('group', { name: 'Where the trip comes from' })
  await expect(ways.getByRole('button')).toHaveCount(4)
  expect(
    await ways
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.textContent),
      ),
  ).toEqual([])
  await ways.getByRole('button', { name: 'Text' }).press('Enter')
  await expect(
    page.getByRole('textbox', { name: /text of a trip file/i }),
  ).toBeVisible()
})

test('a person can choose a folder without a drag', async ({ page }) => {
  await page.goto('/import')
  await page.getByRole('button', { name: 'Folder', exact: true }).press('Enter')
  const choose = page.getByRole('button', { name: 'Choose a folder' })
  const picker = page.waitForEvent('filechooser')
  await choose.press('Enter')
  await (await picker).setFiles(resolve('tests/fixtures/portugal-sample'))
  await expect(page.getByRole('status')).toContainText('8 files found')
  await page.getByRole('button', { name: 'Next', exact: true }).press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Portugal Sample' }),
  ).toBeVisible()
  await expect(
    page.getByText('Fly home', { exact: true }).first(),
  ).toBeVisible()
})

test('one drop imports the trip and both loose day files', async ({
  page,
  browserName,
}) => {
  await page.goto('/import')
  await page.getByRole('button', { name: 'Folder' }).click()
  const files = ['trip.trkip', 'day-1.trkip', 'day-2.trkip'].map((name) =>
    resolve('tests/fixtures/portugal-sample', name),
  )
  const target = page.getByText('Drop a folder here')
  if (browserName === 'chromium') {
    // A native drop clears the item list when the event returns.
    // Playwright's synthetic DataTransfer keeps it alive.
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (!box) throw new Error('Missing drop target')
    const client = await page.context().newCDPSession(page)
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
      await client.send('Input.dispatchDragEvent', {
        type,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        data: { items: [], files, dragOperationsMask: 1 },
      })
    }
    await client.detach()
  } else {
    await target.drop({ files })
  }
  await expect(page.getByText('3 files found')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(
    page.getByRole('heading', { name: 'Portugal Sample' }),
  ).toBeVisible()
  await expect(page.getByText('Arrive in Lisbon')).toBeVisible()
  await expect(page.getByText('Belém by the river')).toBeVisible()
})
