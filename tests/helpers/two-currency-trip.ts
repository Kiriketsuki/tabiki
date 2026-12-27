/**
 * Changes the sample trip, so that it has bookings in euros and yen and a budget
 * in Singapore dollars. With one euro at SGD 1.40 and JPY 175, the sums are:
 *   240 + 480 + 220 euros = 940 euros = SGD 1,316
 *   50,000 yen = 285.71 euros = SGD 400
 */
export const TABLE = { SGD: 1.4, JPY: 175 }

export function addYenAndBudget(name: string, text: string): string {
  if (name !== 'trip.trkip') return text
  return text.replace(
    'bookings:\n',
    `budget:
  home_currency: SGD
  total_amount: 5000
  categories:
    - category: flights
      allocated_amount: 500
    - category: hotels
      allocated_amount: 2000
bookings:
  - id: made-up-ryokan
    type: hotel
    name: 'Made-up Ryokan'
    cost_amount: 50000
    cost_currency: JPY
    details: {}
`,
  )
}

/** The answer of the rate service. */
export const rateRows = (table: Readonly<Record<string, number>>) =>
  Object.entries(table).map(([quote, rate]) => ({
    date: '2026-12-24',
    base: 'EUR',
    quote,
    rate,
  }))
