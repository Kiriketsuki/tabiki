/**
 * Issue 52: every page starts with the chosen theme, not only Settings.
 */
import { test, expect } from './fixtures'
import { booking, fillPhone, flight, trip } from '@test/helpers/filled-trip'

const html = 'html'

test('plain letters change names on the trip, Today and a booking', async ({
  page,
}) => {
  await fillPhone(page)
  const choice = page.getByRole('switch', { name: 'Plain letters for names' })
  await expect(choice).not.toBeChecked()
  await page.goto(trip)
  const title = page.getByRole('heading', { level: 1, name: 'Portugal Sample' })
  await expect(title).toHaveCSS('font-family', /Tabiki Hand/)
  const size = await title.evaluate(
    (element) => getComputedStyle(element).fontSize,
  )
  const day = page.locator('.booking-stops .tabiki-hand').first()
  const openDay = async () => {
    await page.getByText('Other stops', { exact: true }).press('Enter')
    await expect(day).toBeVisible()
  }
  await page.goto(booking(flight))
  await openDay()
  await expect(day).toHaveCSS('font-family', /Tabiki Hand/)
  await page.goto('/settings')
  await choice.press('Space')
  await expect(choice).toBeChecked()
  for (const path of [trip, trip + '/today', booking(flight)]) {
    await page.goto(path)
    if (path === booking(flight)) await openDay()
    const name = page.locator('.tabiki-hand:visible').first()
    await expect(name).toBeVisible()
    await expect(name).not.toHaveCSS('font-family', /Tabiki Hand/)
    if (path === trip) await expect(title).toHaveCSS('font-size', size)
  }
  await page.goto('/settings')
  await expect(choice).toBeChecked()
  await choice.press('Space')
  await page.goto(trip)
  await expect(title).toHaveCSS('font-family', /Tabiki Hand/)
})

test('with less motion the booking title and link change with the paper', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await fillPhone(page)
  await page.goto(booking(flight))
  const back = page.getByRole('link', { name: 'Back to bookings' })
  await expect(back).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Flight to Lisbon' }),
  ).toBeVisible()

  for (const colorScheme of ['dark', 'light'] as const) {
    // Read the first frame of the new paper. A later check can miss old ink.
    const watch = await back.evaluateHandle((link) => {
      const sheet = link.closest('.paper-page')
      const title = sheet?.querySelector('.paper-title h1 bdi')
      if (!sheet || !title) throw new Error('The booking has no title.')
      const color = (part: Element) => getComputedStyle(part).color
      const previous = getComputedStyle(sheet).backgroundColor
      const oldInk = color(link)
      const first = new Promise<string[]>((resolve) => {
        const read = () => {
          const paper = getComputedStyle(sheet)
          if (paper.backgroundColor === previous) requestAnimationFrame(read)
          else resolve([paper.color, color(link), color(title)])
        }
        requestAnimationFrame(read)
      })
      return { first, oldInk }
    })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      colorScheme,
    )
    const [oldInk, ink, link, title] = await watch.evaluate(async (change) => [
      change.oldInk,
      ...(await change.first),
    ])
    await watch.dispose()
    expect(ink).not.toBe(oldInk)
    expect(link).toBe(ink)
    expect(title).toBe(ink)
  }
})

test.describe('Theme at start', () => {
  test('a reload of the trips page keeps the dark theme', async ({
    emptyPage,
  }) => {
    await emptyPage.goto('/')
    await emptyPage.evaluate(() => localStorage.setItem('trkip:theme', 'dark'))
    await emptyPage.reload()
    await expect(emptyPage.locator(html)).toHaveAttribute('data-theme', 'dark')
  })

  test('the choice System follows a dark phone on the trips page', async ({
    emptyPage,
  }) => {
    await emptyPage.emulateMedia({ colorScheme: 'dark' })
    await emptyPage.goto('/')
    await expect(emptyPage.locator(html)).toHaveAttribute('data-theme', 'dark')
  })
})
