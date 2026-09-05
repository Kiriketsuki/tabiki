import { describe, expect, it, vi } from 'vitest'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'
import { budgetTablesMigration } from '@/shared/db/migrations/005-budget-tables'

describe('Migration v5: budget tables', () => {
  it('has version 5', () => {
    expect(budgetTablesMigration.version).toBe(5)
  })

  it('has a non-empty name', () => {
    expect(budgetTablesMigration.name).toBeTruthy()
    expect(typeof budgetTablesMigration.name).toBe('string')
  })

  describe('up()', () => {
    it('creates budget tables and indexes in one batch', async () => {
      const adapter = makeMockAdapter()
      await budgetTablesMigration.up(adapter)
      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      // budget_plans, idx, budget_categories, idx, booking_budget_overrides, exchange_rate_cache
      expect(statements.length).toBeGreaterThanOrEqual(6)
    })

    it('creates budget_plans table with trip_id UNIQUE FK', async () => {
      const adapter = makeMockAdapter()
      await budgetTablesMigration.up(adapter)
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements[0].sql).toMatch(
        /CREATE TABLE IF NOT EXISTS budget_plans/,
      )
      expect(statements[0].sql).toMatch(/trip_id TEXT NOT NULL/)
      expect(statements[0].sql).toMatch(
        /FOREIGN KEY \(trip_id\) REFERENCES trips\(id\)/,
      )
    })

    it('creates budget_categories with category CHECK constraint', async () => {
      const adapter = makeMockAdapter()
      await budgetTablesMigration.up(adapter)
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const categoriesStatement = statements.find((s) =>
        s.sql.includes('budget_categories'),
      )
      expect(categoriesStatement?.sql).toMatch(
        /CHECK.*flights.*hotels.*food.*activities.*misc/,
      )
    })

    it('creates booking_budget_overrides with booking_id FK', async () => {
      const adapter = makeMockAdapter()
      await budgetTablesMigration.up(adapter)
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const overridesStatement = statements.find((s) =>
        s.sql.includes('booking_budget_overrides'),
      )
      expect(overridesStatement?.sql).toMatch(/booking_id TEXT PRIMARY KEY/)
      expect(overridesStatement?.sql).toMatch(
        /FOREIGN KEY \(booking_id\) REFERENCES bookings\(id\)/,
      )
    })

    it('creates exchange_rate_cache with composite primary key', async () => {
      const adapter = makeMockAdapter()
      await budgetTablesMigration.up(adapter)
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      const rateStatement = statements.find((s) =>
        s.sql.includes('exchange_rate_cache'),
      )
      expect(rateStatement?.sql).toMatch(
        /PRIMARY KEY.*base_currency.*target_currency/,
      )
    })
  })

  describe('down()', () => {
    it('drops the tables in reverse dependency order', async () => {
      const adapter = makeMockAdapter()
      await budgetTablesMigration.down(adapter)
      expect(adapter.executeBatch).toHaveBeenCalledOnce()
      const statements = vi.mocked(adapter.executeBatch).mock.calls[0][0]
      expect(statements.map((statement) => statement.sql)).toEqual([
        'DROP TABLE IF EXISTS exchange_rate_cache',
        'DROP TABLE IF EXISTS booking_budget_overrides',
        'DROP TABLE IF EXISTS budget_categories',
        'DROP TABLE IF EXISTS budget_plans',
      ])
    })
  })
})
