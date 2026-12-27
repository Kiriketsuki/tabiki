/**
 * Issue 210: a reload cancels the page files that still load. Firefox reports each
 * one as a failed file. The app must not start a load of its own then, because that
 * cancels the reload of the person.
 */
import { expect, test } from '@playwright/test'
import { stubNetwork } from '@test/helpers/real-database'

// Settings needs this file, and the page waits for it.
const PAGE_STYLE = /\/assets\/AmbientContour-[^/]+\.css$/

test.use({ serviceWorkers: 'block' })

test('a reload during the start brings the page and no message', async ({
  page,
}) => {
  await stubNetwork(page)
  // Firefox does this only now and then. Here, each engine does it each time.
  await page.addInitScript(() => {
    window.addEventListener('beforeunload', () => {
      const left = Number(sessionStorage.getItem('test-left') ?? 0)
      sessionStorage.setItem('test-left', String(left + 1))
      for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
        link.dispatchEvent(new Event('error'))
      }
    })
  })

  let loads = 0
  await page.route('**/settings', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    loads += 1
    // The old page needs time to give its wrong answer.
    if (loads === 2) await new Promise((resolve) => setTimeout(resolve, 1_000))
    return route.continue()
  })
  await page.route(PAGE_STYLE, (route) =>
    // The first file never comes, so the reload cancels it.
    loads === 1 ? undefined : route.continue(),
  )

  const asked = page.waitForRequest(PAGE_STYLE)
  await page.goto('/settings', { waitUntil: 'commit' })
  await asked
  await page.reload()

  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  // A second time means that the app started a load of its own.
  expect(await page.evaluate(() => sessionStorage.getItem('test-left'))).toBe(
    '1',
  )
})
