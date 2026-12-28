/** Issue 558: the line about lost tickets leaves room on a small phone. */
import { expect, test } from '@playwright/test'
import { isMobile } from '@test/helpers/is-mobile'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const NAMES = [
  'Your booking confirmation for the train from Lisbon to Porto on Friday.pdf',
  `${'ticket_without_a_space_'.repeat(6)}.pdf`,
  ...Array.from(
    { length: 6 },
    (_none, at) => `A long name of a made-up ticket from an email ${at}.pdf`,
  ),
]

test.use({
  viewport: { width: 320, height: 568 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

test('many long names leave the button and the trips on the screen', async ({
  page,
}) => {
  await page.route(/^https:/, (route) => route.abort())
  await page.addInitScript((names) => {
    // Only the phone app has files of other apps.
    Object.assign(window, { Capacitor: { isNativePlatform: () => true } })
    localStorage.setItem('tabiki:waiting-files', JSON.stringify(names))
  }, NAMES)
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.goto('/')

  const words = page.locator('.waiting-file__words')
  await expect(words).toContainText('Tabiki closed while Your booking')
  const ok = page.getByRole('button', { name: 'OK', exact: true })
  await expect(ok).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: 'pictures/lost-ticket-names.png' })
  const room = await page.evaluate(() => {
    const text = document.querySelector('.waiting-file__words')!
    const last = document.createRange()
    last.selectNodeContents(text)
    text.scrollTop = text.scrollHeight
    return {
      page: document.querySelector('main')!.clientHeight,
      isLastWordVisible:
        last.getBoundingClientRect().bottom <=
        text.getBoundingClientRect().bottom + 1,
      isTooWide: document.documentElement.scrollWidth > innerWidth,
    }
  })
  expect(room.page).toBeGreaterThan(200)
  expect(room.isLastWordVisible).toBe(true)
  expect(room.isTooWide).toBe(false)

  await ok.click()
  await expect(words).toHaveCount(0)
})
