import { Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { BudgetService } from '@/domains/budget/services/BudgetService'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import { InMemorySqliteAdapter } from '@test/helpers/seeded-db'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import type { TrKipWorld } from '../support/world'

type BudgetWorld = TrKipWorld & {
  db: ISqliteAdapter
  budgetService: BudgetService
  currentTripId: string
  currentPlanId: string
}

When(
  'I create a trip {string} with home currency {string}',
  async function (name: string, currency: string) {
    const world = this as unknown as BudgetWorld
    const tripId = name.toLowerCase().replace(/\s+/g, '-')
    const db = new InMemorySqliteAdapter()
    const runner = new MigrationRunner(db)
    await runner.run(migrations)
    await db.execute(
      `INSERT INTO trips (id, format_version, name, start_date, end_date, home_currency, status, body, extra_fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tripId,
        '1.0',
        name,
        '2027-01-01',
        '2027-01-08',
        currency,
        'planning',
        '',
        null,
        new Date().toISOString(),
        new Date().toISOString(),
      ],
    )
    world.db = db
    world.currentTripId = tripId
    world.budgetService = BudgetService.fromDb(db)
  },
)

When(
  'I fill in the optional budget step with total {string}',
  async function (total: string) {
    const world = this as unknown as BudgetWorld
    const plan = await world.budgetService.createPlan({
      tripId: world.currentTripId,
      homeCurrency: 'SGD',
      totalAmount: Number(total),
    })
    world.currentPlanId = plan.id
  },
)

When(
  'I allocate {string} to flights, {string} to hotels, {string} to food, {string} to activities, {string} to misc',
  async function (
    flights: string,
    hotels: string,
    food: string,
    activities: string,
    misc: string,
  ) {
    const world = this as unknown as BudgetWorld
    const allocations: Partial<Record<BudgetCategory, number>> = {
      flights: Number(flights),
      hotels: Number(hotels),
      food: Number(food),
      activities: Number(activities),
      misc: Number(misc),
    }
    for (const [category, amount] of Object.entries(allocations)) {
      await world.budgetService.updateAllocation(
        world.currentPlanId,
        category as BudgetCategory,
        amount,
        'SGD',
      )
    }
  },
)

Then(
  'a BudgetPlan row is persisted for {string}',
  async function (tripName: string) {
    const world = this as unknown as BudgetWorld
    const tripId = tripName.toLowerCase().replace(/\s+/g, '-')
    const plan = await world.budgetService.getPlanForTrip(tripId)
    expect(plan).not.toBeNull()
  },
)

Then(
  '{int} BudgetCategory rows are persisted with the given allocations',
  async function (count: number) {
    const world = this as unknown as BudgetWorld
    const categories = await world.budgetService.getCategoriesForPlan(
      world.currentPlanId,
    )
    expect(categories.length).toBe(count)
    const nonZero = categories.filter((c) => c.allocated_amount > 0)
    expect(nonZero.length).toBe(count)
  },
)

When(
  'I create a trip {string} and skip the budget step',
  async function (name: string) {
    const world = this as unknown as BudgetWorld
    const tripId = name.toLowerCase().replace(/\s+/g, '-')
    const db = new InMemorySqliteAdapter()
    const runner = new MigrationRunner(db)
    await runner.run(migrations)
    await db.execute(
      `INSERT INTO trips (id, format_version, name, start_date, end_date, home_currency, status, body, extra_fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tripId,
        '1.0',
        name,
        '2027-01-01',
        '2027-01-08',
        'SGD',
        'planning',
        '',
        null,
        new Date().toISOString(),
        new Date().toISOString(),
      ],
    )
    world.db = db
    world.currentTripId = tripId
    world.budgetService = BudgetService.fromDb(db)
    // No createPlan call — skip
  },
)

Then(
  'no BudgetPlan row is persisted for {string}',
  async function (tripName: string) {
    const world = this as unknown as BudgetWorld
    const tripId = tripName.toLowerCase().replace(/\s+/g, '-')
    const plan = await world.budgetService.getPlanForTrip(tripId)
    expect(plan).toBeNull()
  },
)

Then(
  'opening the Budget tab shows the {string} empty state',
  async function (label: string) {
    const world = this as unknown as BudgetWorld
    const trips = (await world.db.execute('SELECT * FROM trips WHERE id = ?', [
      world.currentTripId,
    ])) as Record<string, unknown>[]
    await world.seedTables({ trips })
    await world.goto(`/trips/${world.currentTripId}?sheet=budget`)

    await expect(
      world.page.getByRole('tab', { name: /^budget$/i }),
    ).toHaveAttribute('aria-selected', 'true')
    await expect(world.page.getByRole('heading', { name: label })).toBeVisible()
  },
)

Then('clicking the CTA opens the budget setup form', async function () {
  const world = this as unknown as BudgetWorld
  await world.page.getByRole('button', { name: 'Set up budget' }).click()
  await expect(
    world.page.getByRole('heading', { name: 'Set up budget' }),
  ).toBeVisible()
  await expect(world.page.getByPlaceholder('0.00')).toBeVisible()
})
