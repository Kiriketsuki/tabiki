import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedBudgetCategory } from '@/domains/budget/models/persisted'
import {
  isBudgetCategory,
  type BudgetCategory,
} from '@/domains/budget/models/budget-types'

export class BudgetCategoryRepository extends BaseRepository<PersistedBudgetCategory> {
  readonly tableName = 'budget_categories'

  toRow(entity: PersistedBudgetCategory): Record<string, unknown> {
    return {
      id: entity.id,
      plan_id: entity.plan_id,
      category: entity.category,
      allocated_amount: entity.allocated_amount,
      currency: entity.currency,
    }
  }

  fromRow(row: SqliteAdapterRow): PersistedBudgetCategory {
    const category = row['category'] as string
    return {
      id: row['id'] as string,
      plan_id: row['plan_id'] as string,
      category: isBudgetCategory(category)
        ? category
        : ('misc' as BudgetCategory),
      allocated_amount: (row['allocated_amount'] as number) ?? 0,
      currency: (row['currency'] as string) ?? 'USD',
    }
  }

  async findByPlanId(planId: string): Promise<PersistedBudgetCategory[]> {
    const rows = await this.db.execute(
      `SELECT * FROM budget_categories WHERE plan_id = ?`,
      [planId],
    )
    return rows.map((row) => this.fromRow(row))
  }

  async upsert(entity: PersistedBudgetCategory): Promise<void> {
    const row = this.toRow(entity)
    const columns = Object.keys(row)
    const placeholders = columns.map(() => '?').join(', ')
    const values = columns.map((col) => row[col])
    await this.db.execute(
      `INSERT OR REPLACE INTO ${this.tableName} (${columns.join(', ')}) VALUES (${placeholders})`,
      values,
    )
  }
}
