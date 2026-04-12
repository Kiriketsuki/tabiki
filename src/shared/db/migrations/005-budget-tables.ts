import type { Migration } from '../MigrationRunner'

export const budgetTablesMigration: Migration = {
  version: 5,
  name: 'budget_tables',

  async up(db) {
    await db.executeBatch([
      {
        sql: `CREATE TABLE IF NOT EXISTS budget_plans (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL UNIQUE,
  home_currency TEXT NOT NULL DEFAULT 'USD',
  total_amount REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_budget_plans_trip_id ON budget_plans(trip_id)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS budget_categories (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES budget_plans(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK(category IN ('flights','hotels','food','activities','misc')),
  allocated_amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  UNIQUE(plan_id, category)
)`,
      },
      {
        sql: `CREATE INDEX IF NOT EXISTS idx_budget_categories_plan_id ON budget_categories(plan_id)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS booking_budget_overrides (
  booking_id TEXT PRIMARY KEY,
  excluded INTEGER NOT NULL DEFAULT 0 CHECK(excluded IN (0,1)),
  override_category TEXT CHECK(override_category IN ('flights','hotels','food','activities','misc')),
  updated_at TEXT NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
)`,
      },
      {
        sql: `CREATE TABLE IF NOT EXISTS exchange_rate_cache (
  base_currency TEXT NOT NULL,
  target_currency TEXT NOT NULL,
  rate REAL NOT NULL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY(base_currency, target_currency)
)`,
      },
    ])
  },

  async down(db) {
    await db.executeBatch([
      { sql: `DROP TABLE IF EXISTS exchange_rate_cache` },
      { sql: `DROP TABLE IF EXISTS booking_budget_overrides` },
      { sql: `DROP TABLE IF EXISTS budget_categories` },
      { sql: `DROP TABLE IF EXISTS budget_plans` },
    ])
  },
}
