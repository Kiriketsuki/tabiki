import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedBudgetPlan } from '@/domains/budget/models/persisted'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'

export class BudgetPlanRepository extends BaseRepository<PersistedBudgetPlan> {
  readonly tableName = 'budget_plans'

  toRow(entity: PersistedBudgetPlan): Record<string, unknown> {
    return {
      id: entity.id,
      trip_id: entity.trip_id,
      home_currency: entity.home_currency,
      total_amount: entity.total_amount,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    }
  }

  fromRow(row: SqliteAdapterRow): PersistedBudgetPlan {
    return {
      id: row['id'] as string,
      trip_id: row['trip_id'] as string,
      home_currency: (row['home_currency'] as string) ?? 'USD',
      total_amount: (row['total_amount'] as number) ?? 0,
      created_at: row['created_at'] as string,
      updated_at: row['updated_at'] as string,
    }
  }

  async create(entity: PersistedBudgetPlan): Promise<PersistedBudgetPlan> {
    const now = new Date().toISOString()
    return super.create({
      ...entity,
      created_at: entity.created_at || now,
      updated_at: entity.updated_at || now,
    })
  }

  async update(entity: PersistedBudgetPlan): Promise<PersistedBudgetPlan> {
    const now = new Date().toISOString()
    return super.update({
      ...entity,
      updated_at: now,
    })
  }

  async findByTripId(tripId: string): Promise<PersistedBudgetPlan | null> {
    const rows = await this.db.execute(
      `SELECT * FROM budget_plans WHERE trip_id = ? LIMIT 1`,
      [tripId],
    )
    if (rows.length === 0) return null
    return this.fromRow(rows[0])
  }
}

// Re-export to keep isBudgetCategory accessible where needed
export { isBudgetCategory }
