import { BaseRepository } from '@/shared/db/BaseRepository'
import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { deserializeExtraFields } from '@/shared/db/extraFields'
import { itemFromRow } from '@/domains/trip/repositories/TripRepository'
import { dayToRow } from '@/domains/trip-data/mappers/row-fns'

export class DayRepository extends BaseRepository<PersistedDay> {
  readonly tableName = 'days'

  toRow(entity: PersistedDay): Record<string, unknown> {
    return dayToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedDay {
    const citiesRaw = row['cities'] as string | null
    let cities: string[] | undefined
    if (citiesRaw) {
      try {
        cities = JSON.parse(citiesRaw) as string[]
      } catch {
        cities = undefined
      }
    }
    const extra = deserializeExtraFields(row['extra_fields'] as string | null)
    return {
      ...(extra ?? {}),
      id: row['id'] as string,
      trip_id: row['trip_id'] as string,
      format_version: row['format_version'] as string,
      date: row['date'] as string,
      day_number: row['day_number'] as number,
      title: (row['title'] as string) ?? undefined,
      cities,
      body: row['body'] as string,
    }
  }

  async findByTripId(tripId: string): Promise<PersistedDay[]> {
    const rows = await this.db.execute(
      `SELECT * FROM days WHERE trip_id = ? ORDER BY day_number`,
      [tripId],
    )
    return rows.map((r) => this.fromRow(r))
  }

  /**
   * Compute MAX(day_number) for a trip by reading the DB directly.
   * Prefer this over reading view state, which can be stale relative to
   * concurrent inserts (cloud sync refresh, other emit sites) — `isAddingDay`
   * local locks do not protect against cross-source races.
   *
   * NOTE: Migration 006 enforces UNIQUE(trip_id, day_number) at the DB layer.
   * This MAX() query is still useful as a belt-and-suspenders guard against
   * stale view-state races between emit sites.
   */
  async getNextDayNumber(tripId: string): Promise<number> {
    const rows = await this.db.execute(
      `SELECT COALESCE(MAX(day_number), 0) AS max_day FROM days WHERE trip_id = ?`,
      [tripId],
    )
    const maxDay = (rows[0]?.['max_day'] as number | null) ?? 0
    return maxDay + 1
  }

  async findWithItems(
    dayId: string,
  ): Promise<{ day: PersistedDay; items: PersistedItem[] } | null> {
    const dayRows = await this.db.execute(`SELECT * FROM days WHERE id = ?`, [
      dayId,
    ])
    if (dayRows.length === 0) return null

    const itemRows = await this.db.execute(
      `SELECT * FROM items WHERE day_id = ? ORDER BY sort_order`,
      [dayId],
    )

    return {
      day: this.fromRow(dayRows[0]),
      items: itemRows.map((r) => itemFromRow(r)),
    }
  }
}
