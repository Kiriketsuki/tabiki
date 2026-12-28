import { expect, test, type Page } from '@playwright/test'
import { restoreTicket } from '@test/helpers/restore-ticket'

/** The number of tickets that the phone keeps. */
const tickets = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const opening = indexedDB.open('tabiki-attachments')
        opening.onerror = () => reject(new Error('The store does not open.'))
        // After the delete, the store can be missing. Then this makes no new one.
        opening.onupgradeneeded = () => {
          opening.transaction?.abort()
          opening.onerror = (event) => {
            event.preventDefault()
            resolve(0)
          }
        }
        opening.onsuccess = () => {
          const store = opening.result
          const counting = store.transaction('files').objectStore('files')
          counting.count().onsuccess = ({ target }) => {
            store.close()
            resolve((target as IDBRequest<number>).result)
          }
        }
      }),
  )

test('Issue 512: deletes all trips in a browser that cannot list its stores', async ({
  page,
  context,
}) => {
  // Firefox has this function from version 126 on.
  await context.addInitScript(() => {
    Reflect.deleteProperty(IDBFactory.prototype, 'databases')
  })
  await restoreTicket(page, 'ticket.pdf')
  expect(await tickets(page)).toBeGreaterThan(0)
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.getByText('Portugal Sample').first()).toBeVisible()

  const answer = page.getByRole('button', { name: 'Delete all trips' })
  await answer.click()
  await answer.click()

  await expect(second.getByText('No trips yet.')).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('No trips yet.')).toBeVisible()
  expect(await tickets(page)).toBe(0)
})
