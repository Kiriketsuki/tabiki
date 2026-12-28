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

const NOTES = NAMES.map((name, at) => ({ id: `attachment-${at}`, name }))

test.use({
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

const PHONES = [
  { name: 'upright', width: 320, height: 568, room: 200 },
  { name: 'on its side', width: 568, height: 320, room: 48 },
]

for (const { name, width, height, room: least } of PHONES)
  test(`many long names leave room on a small phone ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await page.route(/^https:/, (route) => route.abort())
    await page.addInitScript((notes) => {
      // Only the phone app has files of other apps.
      Object.assign(window, { Capacitor: { isNativePlatform: () => true } })
      localStorage.setItem('tabiki:waiting-files', JSON.stringify(notes))
    }, NOTES)
    await installSeededDb(page, seedOf(sampleTrip()))
    await page.goto('/')

    const words = page.locator('.waiting-file__words')
    await expect(words).toContainText('Tabiki closed while Your booking')
    const ok = page.getByRole('button', { name: 'OK', exact: true })
    await expect(ok).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: `pictures/lost-ticket-names-${width}.png` })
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
    expect(room.page).toBeGreaterThan(least)
    expect(room.isLastWordVisible).toBe(true)
    expect(room.isTooWide).toBe(false)

    // A person with a keyboard can reach the last name, then the whole answer.
    for (const size of [200, 312]) {
      await page.evaluate((n) => {
        document.documentElement.style.fontSize = n + '%'
      }, size)
      await expect(ok).toBeInViewport({ ratio: 1 })
      await words.focus()
      await page.keyboard.press('Home')
      await expect.poll(() => words.evaluate((el) => el.scrollTop)).toBe(0)
      await page.keyboard.press('End')
      await expect
        .poll(() =>
          words.evaluate(
            (el) => el.scrollHeight - el.clientHeight - el.scrollTop,
          ),
        )
        .toBeLessThanOrEqual(1)
      await page.keyboard.press('Tab')
      await expect(ok).toBeFocused()
      await expect(ok).toBeInViewport({ ratio: 1 })
    }
    await page.keyboard.press('Enter')
    await expect(words).toHaveCount(0)
  })
