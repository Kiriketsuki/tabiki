/** Controls of the phone walks that run in a copy of the page. */
const STEP_LIMIT = 120_000
const TRIP = 'Portugal Sample'

export async function until<T>(
  what: string,
  find: () => T | undefined | null | false,
  limit = STEP_LIMIT,
): Promise<T> {
  const end = performance.now() + limit
  for (;;) {
    const found = find()
    if (found) return found
    if (performance.now() > end) throw new Error(`Not there: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

export const nameOf = (element: Element) =>
  (element.getAttribute('aria-label') ?? element.textContent).trim()

/** Waits for a button or a link with this name, and taps it. */
export async function tap(name: string, inside = 'body'): Promise<void> {
  const button = await until(name, () =>
    [
      ...document.querySelectorAll<HTMLElement>(`${inside} :is(button, a)`),
    ].find(
      (element) =>
        nameOf(element) === name &&
        !(element as HTMLButtonElement).disabled &&
        element.getAttribute('aria-disabled') !== 'true',
    ),
  )
  button.click()
}

export const text = (words: string, limit?: number) =>
  until(words, () => document.body.textContent.includes(words), limit)

export async function openTrip(): Promise<void> {
  await tap('Trips')
  const row = await until(TRIP, () =>
    [...document.querySelectorAll<HTMLElement>('.field-journal button')].find(
      (button) => nameOf(button).includes(TRIP),
    ),
  )
  row.click()
}
