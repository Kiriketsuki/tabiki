// @vitest-environment node
import { expect, it } from 'vitest'
import { InMemorySqliteAdapter } from '@test/helpers/seeded-db'
import { sampleDevice } from '@test/helpers/backup-device'
import { differences, readTables } from '@test/helpers/database-changes'
import { BudgetService } from '@/domains/budget/services/BudgetService'

it('keeps the other budget choice when changing one field of a booking', async () => {
  const { sql, db } = await sampleDevice()
  try {
    const budget = BudgetService.fromDb(db)
    const bookingId = 'sample-flight-out'
    const expected = readTables(sql)
    const choice = expected.booking_budget_overrides[bookingId]
    await budget.setBookingOverride({ bookingId, overrideCategory: 'food' })
    choice.override_category = 'food'
    expect.soft(differences(expected, readTables(sql))).toEqual([])
    await budget.setBookingOverride({ bookingId, excluded: false })
    choice.excluded = 0
    expect.soft(differences(expected, readTables(sql))).toEqual([])
    await budget.setBookingOverride({ bookingId, overrideCategory: null })
    choice.override_category = null
    expect(differences(expected, readTables(sql))).toEqual([])
  } finally {
    sql.close()
  }
})

it('persists both changes in the budget scenarios', async () => {
  const db = new InMemorySqliteAdapter()
  const budget = BudgetService.fromDb(db)
  const bookingId = 'sample-flight-out'
  const read = () =>
    db.execute('SELECT * FROM booking_budget_overrides WHERE booking_id = ?', [
      bookingId,
    ])
  await budget.setBookingOverride({ bookingId, overrideCategory: 'activities' })
  expect(await read()).toMatchObject([
    { override_category: 'activities', excluded: 0 },
  ])
  await budget.setBookingOverride({ bookingId, excluded: true })
  expect(await read()).toMatchObject([
    { override_category: 'activities', excluded: 1 },
  ])
})
