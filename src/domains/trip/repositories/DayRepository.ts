import { PlainError } from '@/domains/trip-data/services/plain-error'
import { BaseRepository } from '@/shared/db/BaseRepository'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import type {
  PersistedDay,
  PersistedTrip,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  DayContent,
  DayPlan,
} from '@/domains/itinerary/services/plan-days'
import { keepTripDate } from '@/shared/db/trip-date'
import { deserializeExtraFields } from '@/shared/db/extraFields'
import { itemFromRow } from '@/domains/trip/repositories/TripRepository'
import { dayToRow } from '@/domains/trip-data/mappers/row-fns'

interface Statement {
  readonly sql: string
  readonly params: unknown[]
}

/** What a person writes about a day. */
export type DayWords = Pick<PersistedDay, 'title' | 'body'>

/** What the screen read before it made a plan for the days. */
export interface PlannedFrom {
  readonly trip: Pick<PersistedTrip, 'start_date' | 'end_date'> &
    Partial<Pick<PersistedTrip, 'name'>>
  readonly days: readonly PersistedDay[]
}

const HAS_STOPS = `EXISTS (SELECT 1 FROM items WHERE items.day_id = days.id)`
const HAS_PINS = `EXISTS (SELECT 1 FROM pins WHERE pins.day_id = days.id)`

/** Compares each field of the days, the extra fields too. */
function isSameDays(
  a: readonly PersistedDay[],
  b: readonly PersistedDay[],
): boolean {
  const describe = (days: readonly PersistedDay[]): string =>
    JSON.stringify([...days].sort((x, y) => x.id.localeCompare(y.id)))
  return describe(a) === describe(b)
}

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
   * Saves only the name and the note of a day, in one transaction. Nothing changes
   * when another window wrote them since the screen read them, because a text would
   * then go away without a word.
   */
  async saveWords(
    before: Pick<PersistedDay, 'id' | keyof DayWords>,
    { title, body }: DayWords,
  ): Promise<void> {
    await this.db.executeBatch(
      [
        {
          sql: `UPDATE days SET title = ?, body = ? WHERE id = ?`,
          params: [title || null, body, before.id],
        },
      ],
      async (reader) => {
        const [saved] = await reader.execute(
          `SELECT title, body FROM days WHERE id = ?`,
          [before.id],
        )
        if (!saved) {
          throw new PlainError(
            'This day is no longer in the trip. Copy your text, then reload the page.',
          )
        }
        const isSameName = (saved['title'] ?? '') === (before.title ?? '')
        if (!isSameName || saved['body'] !== before.body) {
          throw new PlainError(
            'This day changed in another window. Copy your text, then reload the page.',
          )
        }
      },
    )
  }

  /** The days of the trip that hold a stop, and those that hold a pin. */
  async findContent(tripId: string): Promise<DayContent> {
    const idsWith = async (condition: string): Promise<Set<string>> => {
      const rows = await this.db.execute(
        `SELECT id FROM days WHERE trip_id = ? AND ${condition}`,
        [tripId],
      )
      return new Set(rows.map((row) => row['id'] as string))
    }
    return {
      withStops: await idsWith(HAS_STOPS),
      withPins: await idsWith(HAS_PINS),
    }
  }

  /**
   * Saves a plan for the days in one transaction, after the given statements.
   * Nothing changes if another tab changed the trip or its days since the screen
   * read them. The check covers each field of a day, because a text can make an
   * empty day a used day.
   */
  async saveDays(
    tripId: string,
    plannedFrom: PlannedFrom,
    plan: DayPlan,
    before: readonly Statement[] = [],
  ): Promise<void> {
    // Without other statements, the app repairs the days by itself.
    const isRepair = before.length === 0
    const date = keepTripDate('?', [tripId])
    await this.db.executeBatch(
      [
        ...before,
        ...this.#planStatements(plan),
        ...(isRepair ? [date.statement] : []),
      ],
      async (reader) => {
        await date.read(reader)
        const [trip] = await reader.execute(
          `SELECT name, start_date, end_date FROM trips WHERE id = ?`,
          [tripId],
        )
        const { name, start_date, end_date } = plannedFrom.trip
        const isSameTrip =
          trip?.['start_date'] === start_date &&
          trip['end_date'] === end_date &&
          (name === undefined || trip['name'] === name)
        const inTransaction = new DayRepository(reader as ISqliteAdapter)
        const saved = await inTransaction.findByTripId(tripId)
        const { withStops, withPins } = await inTransaction.findContent(tripId)
        const givesPinsAway = new Set(plan.movePins.map(({ fromId }) => fromId))
        const removesUsedDay = plan.removeIds.some(
          (id) =>
            withStops.has(id) || (withPins.has(id) && !givesPinsAway.has(id)),
        )
        const isUnchanged = isSameTrip && isSameDays(saved, plannedFrom.days)
        if (removesUsedDay || !isUnchanged) {
          throw new PlainError('This trip changed. Reload the page.')
        }
      },
    )
  }

  #planStatements(plan: DayPlan): Statement[] {
    const { create, change, removeIds, movePins } = plan
    return [
      ...movePins.map(({ fromId, toId }) => ({
        sql: `UPDATE pins SET day_id = ? WHERE day_id = ?`,
        params: [toId, fromId],
      })),
      // The check for content is here again, so a used day can never go away.
      ...removeIds.map((id) => ({
        sql: `DELETE FROM days WHERE id = ? AND NOT ${HAS_STOPS} AND NOT ${HAS_PINS}`,
        params: [id],
      })),
      // A trip can hold each number once, so the old numbers go first.
      ...change.map((day) => ({
        sql: `UPDATE days SET day_number = -day_number WHERE id = ?`,
        params: [day.id],
      })),
      ...change.map((day) => ({
        sql: `UPDATE days SET date = ?, day_number = ? WHERE id = ?`,
        params: [day.date, day.day_number, day.id],
      })),
      ...create.map((day) => {
        const row = this.toRow(day)
        const columns = Object.keys(row)
        return {
          sql: `INSERT INTO days (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
          params: Object.values(row),
        }
      }),
    ]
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
