import { Given } from '@cucumber/cucumber'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { InMemorySqliteAdapter } from '@test/helpers/seeded-db'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { BudgetService } from '@/domains/budget/services/BudgetService'

interface BudgetWorld {
  db: ISqliteAdapter
  currentTripId: string
  budgetService: BudgetService
  defaultCurrency: string
}

Given(
  'the trip {string} with home currency {string} exists',
  async function (name: string, currency: string) {
    const db = new InMemorySqliteAdapter()
    const runner = new MigrationRunner(db)
    await runner.run(migrations)
    const tripId = name.toLowerCase().replace(/\s+/g, '-')
    await db.execute(
      `INSERT INTO trips (id, format_version, name, start_date, end_date, home_currency, status, body, extra_fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tripId,
        '1.0',
        name,
        '2026-04-01',
        '2026-04-08',
        currency,
        'planning',
        '',
        null,
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      ],
    )
    const world = this as unknown as BudgetWorld
    world.db = db
    world.currentTripId = tripId
    world.budgetService = BudgetService.fromDb(db)
  },
)

Given('the app default home currency is {string}', function (currency: string) {
  ;(this as unknown as BudgetWorld).defaultCurrency = currency
})

Given(
  'the exchange rate cache contains {string} fetched today',
  async function (rateExpr: string) {
    const match = rateExpr.match(/(\w+)[→>](\w+)\s*=\s*([\d.]+)/)
    if (!match) return
    const [, base, target, rateStr] = match
    const rate = Number(rateStr)
    const db = (this as unknown as BudgetWorld).db
    const now = new Date().toISOString()
    // Store forward rate (e.g. SGD→JPY = 110)
    await db.execute(
      `INSERT INTO exchange_rate_cache (base_currency, target_currency, rate, fetched_at) VALUES (?, ?, ?, ?)`,
      [base, target, rate, now],
    )
    // Store inverse rate so reverse conversions work (e.g. JPY→SGD = 1/110)
    await db.execute(
      `INSERT INTO exchange_rate_cache (base_currency, target_currency, rate, fetched_at) VALUES (?, ?, ?, ?)`,
      [target, base, 1 / rate, now],
    )
  },
)
