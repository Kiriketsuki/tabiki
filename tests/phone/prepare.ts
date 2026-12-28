import { readFileSync } from 'node:fs'
import { control, type Page } from './page.ts'
import { DAYS, replay, sevenDaysZip } from './seven-days.ts'

export const TRIP = '/trips/portugal-sample'
export const FIRST_DAY = { css: '[data-day-id]', text: 'Day 1' }

export async function importTrip(page: Page, address: string): Promise<void> {
  await page.driver.open(`${address}/import`)
  await page.see({ css: 'button', text: 'Choose a file' })
  const type = 'application/zip'
  await page.chooseFile('input[type=file]', 'trip.zip', type, sevenDaysZip())
  await page.timeTap(control('Import'), FIRST_DAY)
}

/** One PDF ticket for each of the seven days. */
export async function addTickets(page: Page, address: string): Promise<void> {
  const ticket = readFileSync('tests/fixtures/ticket.pdf')
  for (const { bookingId } of DAYS) {
    await page.driver.open(`${address}${TRIP}/bookings/${bookingId}`)
    await page.see({ css: 'button', text: 'Add a file' })
    const field = 'input[type=file][accept*=pdf]'
    await page.chooseFile(field, 'ticket.pdf', 'application/pdf', ticket)
    const ready = { css: '[role=status]', text: 'Ready for offline use.' }
    await page.see(ready)
  }
}

/** Saves the map of the trip and gives the words of its window. */
export async function saveMap(page: Page, address: string): Promise<string> {
  await page.driver.open(`${address}${TRIP}`)
  await page.see(FIRST_DAY)
  const { panel } = await page.driver.run(replay, 'save-map', DAYS[0])
  return String(panel).replaceAll('\n', ' / ')
}
