import { PlainError } from '@/domains/trip-data/services/plain-error'
import {
  buildInsert,
  buildUpdate,
} from '@/domains/trip-data/builders/statement-builder'
import { budgetCategoryToRow, budgetPlanToRow } from '../mappers/budget-mapper'
import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type {
  PersistedBudgetPlan,
  PersistedBudgetCategory,
} from '@/domains/budget/models/persisted'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'

export class BudgetPlanRepository extends BaseRepository<PersistedBudgetPlan> {
  readonly tableName = 'budget_plans'

  toRow(entity: PersistedBudgetPlan): Record<string, unknown> {
    return budgetPlanToRow(entity)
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

  async createWithCategories(
    plan: PersistedBudgetPlan,
    categories: readonly PersistedBudgetCategory[],
  ) {
    await this.db.executeBatch(
      [
        buildInsert(this.tableName, this.toRow(plan)),
        ...categories.map((category) =>
          buildInsert('budget_categories', budgetCategoryToRow(category)),
        ),
      ],
      async (reader) => {
        const [existing] = await reader.execute(
          'SELECT id FROM budget_plans WHERE trip_id = ?',
          [plan.trip_id],
        )
        if (existing)
          throw new PlainError(
            'This trip already has a budget. Reload the page.',
          )
      },
    )
    return plan
  }

  /** Changes the plan and its five categories in one write. */
  async updateWithCategories(
    plan: PersistedBudgetPlan,
    categories: readonly PersistedBudgetCategory[],
  ): Promise<void> {
    await this.db.executeBatch([
      buildUpdate(this.tableName, this.toRow(plan)),
      ...categories.map((category) => {
        const { sql, params } = buildInsert(
          'budget_categories',
          budgetCategoryToRow(category),
        )
        return { sql: sql.replace('INSERT', 'INSERT OR REPLACE'), params }
      }),
    ])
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
