import type { Page } from '@playwright/test'

/** Fail on each load, until the test deletes its sample and clears the session. */
export async function failFrame(page: Page) {
  await page.evaluate(() => sessionStorage.setItem('fail-frame', 'yes'))
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('fail-frame')) return
    // The frame sorts this list when it starts. Only this comparison fails.
    const dates = ['2098-01-01', '2098-01-02']
    localStorage.setItem(
      'tabiki:coming-trips',
      JSON.stringify(
        dates.map((date) => ({
          id: 'portugal-sample',
          slug: date,
          start_date: date,
          end_date: date,
        })),
      ),
    )
    const compare = String.prototype.localeCompare
    Object.defineProperty(String.prototype, 'localeCompare', {
      value(this: string, ...args: Parameters<typeof compare>) {
        if (dates.includes(String(this)) && dates.includes(args[0])) {
          throw new Error('Sample frame error')
        }
        return compare.apply(this, args)
      },
    })
  })
}
