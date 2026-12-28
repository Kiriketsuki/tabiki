import { fromStoredPoint, withoutNoPlace } from '@/shared/point'
import { PlainError } from '@/domains/trip-data/services/plain-error'
import { BaseRepository } from '@/shared/db/BaseRepository'
import {
  cleanAttachments,
  withAttachmentAccess,
} from '@/domains/booking/services/attachment-cleanup'
import type { SqliteAdapterRow, SqliteReader } from '@/shared/db/SqliteAdapter'
import type {
  PersistedTrip,
  PersistedDestination,
  PersistedDay,
  FullTrip,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { pinFromRow } from '@/domains/map/mappers/pin-row-fns'
import { deserializeExtraFields } from '@/shared/db/extraFields'
import type { DestinationValues } from '../destination-drafts'
import { destinationStatements } from '../services/destination-statements'
import { planDays } from '@/domains/itinerary/services/plan-days'
import { isISODate } from '@/domains/itinerary/utils/date-iso'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'
import { buildInsert } from '@/domains/trip-data/builders/statement-builder'
import { dayToRow, tripToRow } from '@/domains/trip-data/mappers/row-fns'
import {
  bookingAttachmentFromRow,
  bookingFromRow,
  bookingItemLinkFromRow,
} from '@/domains/booking/mappers/row-fns'
import type {
  PersistedBudgetPlan,
  PersistedBudgetCategory,
} from '@/domains/budget/models/persisted'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import { BookingBudgetOverrideRepository } from '@/domains/budget/repositories/BookingBudgetOverrideRepository'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'

export interface TripOverview {
  readonly trip: PersistedTrip
  readonly destinations: readonly PersistedDestination[]
  readonly tags: readonly string[]
}

export class TripRepository extends BaseRepository<PersistedTrip> {
  readonly tableName = 'trips'

  override async delete(
    id: string,
    check?: (db: SqliteReader) => Promise<void>,
  ) {
    await withAttachmentAccess(() =>
      this.db.executeBatch(
        [{ sql: 'DELETE FROM trips WHERE id = ?', params: [id] }],
        check,
      ),
    )
    await cleanAttachments(this.db)
  }

  toRow(entity: PersistedTrip): Record<string, unknown> {
    return tripToRow(entity)
  }

  fromRow(row: SqliteAdapterRow): PersistedTrip {
    const extra = deserializeExtraFields(row['extra_fields'] as string | null)
    return {
      ...(extra ?? {}),
      id: row['id'] as string,
      slug: row['id'] as string,
      format_version: row['format_version'] as string,
      name: row['name'] as string,
      start_date: row['start_date'] as string,
      end_date: row['end_date'] as string,
      home_currency: row['home_currency'] as string,
      status: (row['status'] as PersistedTrip['status']) ?? 'planning',
      body: row['body'] as string,
      created_at: row['created_at'] as string,
      updated_at: row['updated_at'] as string,
    }
  }

  async create(entity: PersistedTrip): Promise<PersistedTrip> {
    if (entity.id !== entity.slug) {
      throw new Error('PersistedTrip.id must equal PersistedTrip.slug')
    }
    const now = new Date().toISOString()
    return super.create({ ...entity, created_at: now, updated_at: now })
  }

  /** Writes a new trip with its days and the places where it goes. */
  async createWithDays(
    entity: PersistedTrip,
    goals: readonly DestinationValues[] = [],
  ) {
    const { id, slug, start_date: startDate, end_date: endDate } = entity
    if (
      id !== slug ||
      !isISODate(startDate) ||
      !isISODate(endDate) ||
      startDate > endDate
    )
      throw new PlainError('Check the trip and its dates.')
    const now = new Date().toISOString()
    const trip = { ...entity, created_at: now, updated_at: now }
    const { create } = planDays(
      {
        tripId: id,
        days: [],
        content: { withStops: new Set(), withPins: new Set() },
        startDate,
        endDate,
      },
      generateNanoid,
    )
    await this.db.executeBatch(
      [
        buildInsert(this.tableName, this.toRow(trip)),
        ...create.map((day) => buildInsert('days', dayToRow(day))),
        ...destinationStatements(id, [], {
          add: goals,
          change: [],
          removeIds: [],
          renames: [],
        }),
      ],
      async (reader) => {
        const [saved] = await reader.execute(
          'SELECT id FROM trips WHERE id = ?',
          [id],
        )
        if (saved) throw new PlainError('This trip already exists.')
      },
    )
    return { trip, createdDayNumbers: create.map((day) => day.day_number) }
  }

  async update(entity: PersistedTrip): Promise<PersistedTrip> {
    if (entity.id !== entity.slug) {
      throw new Error('PersistedTrip.id must equal PersistedTrip.slug')
    }
    const now = new Date().toISOString()
    return super.update({ ...entity, updated_at: now })
  }

  async findByTag(tag: string): Promise<PersistedTrip[]> {
    const rows = await this.db.execute(
      `SELECT t.* FROM trips t JOIN trip_tags tt ON t.id = tt.trip_id WHERE tt.tag = ?`,
      [tag],
    )
    return rows.map((r) => this.fromRow(r))
  }

  async findByDestinationCountry(country: string): Promise<PersistedTrip[]> {
    const rows = await this.db.execute(
      `SELECT DISTINCT t.* FROM trips t JOIN destinations d ON t.id = d.trip_id WHERE d.country = ?`,
      [country],
    )
    return rows.map((r) => this.fromRow(r))
  }

  async findWithDestinations(slug: string): Promise<{
    trip: PersistedTrip
    destinations: PersistedDestination[]
  } | null> {
    const tripRows = await this.db.execute(`SELECT * FROM trips WHERE id = ?`, [
      slug,
    ])
    if (tripRows.length === 0) return null

    const destRows = await this.db.execute(
      `SELECT * FROM destinations WHERE trip_id = ? ORDER BY sort_order`,
      [slug],
    )

    return {
      trip: this.fromRow(tripRows[0]),
      destinations: destRows.map((r) => destinationFromRow(r)),
    }
  }

  /**
   * Reads what the list of trips shows. One transaction covers all trips, because
   * each one costs a lock and several slow requests in Safari.
   */
  async findOverviews(): Promise<TripOverview[]> {
    const read = async (db: SqliteReader): Promise<TripOverview[]> => {
      const trips = await db.execute(`SELECT * FROM trips`)
      if (trips.length === 0) return []
      const destinations = await db.execute(
        `SELECT * FROM destinations ORDER BY trip_id, sort_order`,
      )
      const tags = await db.execute(
        `SELECT * FROM trip_tags ORDER BY trip_id, tag`,
      )
      const ofTrip = (rows: readonly SqliteAdapterRow[], id: unknown) =>
        rows.filter((row) => row['trip_id'] === id)
      return trips.map((row) => ({
        trip: this.fromRow(row),
        destinations: ofTrip(destinations, row['id']).map(destinationFromRow),
        tags: ofTrip(tags, row['id']).map((tag) => tag['tag'] as string),
      }))
    }
    return this.db.transaction ? this.db.transaction(read) : read(this.db)
  }

  async findWithEverything(slug: string): Promise<FullTrip | null> {
    // Each separate transaction checks the file and its journals again.
    // A merge or delete check already supplies a reader inside its transaction.
    const read = (db: SqliteReader) => this.readTrip(db, slug)
    return this.db.transaction ? this.db.transaction(read) : read(this.db)
  }

  private async readTrip(
    db: SqliteReader,
    slug: string,
  ): Promise<FullTrip | null> {
    const tripRows = await db.execute(`SELECT * FROM trips WHERE id = ?`, [
      slug,
    ])
    if (tripRows.length === 0) return null

    const destRows = await db.execute(
      `SELECT * FROM destinations WHERE trip_id = ? ORDER BY sort_order`,
      [slug],
    )
    const dayRows = await db.execute(
      `SELECT * FROM days WHERE trip_id = ? ORDER BY day_number`,
      [slug],
    )

    const dayIds = dayRows.map((r) => r['id'] as string)
    let itemRows: SqliteAdapterRow[] = []
    if (dayIds.length > 0) {
      const placeholders = dayIds.map(() => '?').join(', ')
      itemRows = await db.execute(
        `SELECT * FROM items WHERE day_id IN (${placeholders}) ORDER BY sort_order`,
        dayIds,
      )
    }

    const tagRows = await db.execute(
      `SELECT tag FROM trip_tags WHERE trip_id = ? ORDER BY tag`,
      [slug],
    )
    const pinRows = await db.execute(
      `SELECT * FROM pins WHERE trip_id = ? ORDER BY COALESCE(sort_order, 2147483647), updated_at, id`,
      [slug],
    )
    const bookingRows = await db.execute(
      `SELECT * FROM bookings WHERE trip_id = ? ORDER BY COALESCE(date_start, '9999-12-31T23:59:59.999Z'), updated_at, id`,
      [slug],
    )
    const bookingIds = bookingRows.map((row) => row['id'] as string)
    let bookingLinkRows: SqliteAdapterRow[] = []
    let bookingAttachmentRows: SqliteAdapterRow[] = []
    if (bookingIds.length > 0) {
      const placeholders = bookingIds.map(() => '?').join(', ')
      bookingLinkRows = await db.execute(
        `SELECT * FROM booking_item_links WHERE booking_id IN (${placeholders}) ORDER BY booking_id, item_id`,
        bookingIds,
      )
      bookingAttachmentRows = await db.execute(
        `SELECT * FROM booking_attachments WHERE booking_id IN (${placeholders}) ORDER BY created_at, id`,
        bookingIds,
      )
    }

    return {
      trip: this.fromRow(tripRows[0]),
      destinations: destRows.map((r) => destinationFromRow(r)),
      days: dayRows.map((r) => dayFromRow(r)),
      items: itemRows.map((r) => itemFromRow(r)),
      bookings: bookingRows.map((row) => bookingFromRow(row)),
      booking_links: bookingLinkRows.map((row) => bookingItemLinkFromRow(row)),
      booking_attachments: bookingAttachmentRows.map((row) =>
        bookingAttachmentFromRow(row),
      ),
      pins: pinRows.map((row) => pinFromRow(row)),
      tags: tagRows.map((r) => r['tag'] as string),
      ...(await this.loadBudget(db, slug)),
      booking_budget_overrides: await new BookingBudgetOverrideRepository(
        this.db,
      ).findByTripId(slug, db),
    }
  }

  private async loadBudget(
    db: SqliteReader,
    tripId: string,
  ): Promise<{
    budget_plan?: PersistedBudgetPlan
    budget_categories?: readonly PersistedBudgetCategory[]
  }> {
    const planRows = await db.execute(
      `SELECT * FROM budget_plans WHERE trip_id = ? LIMIT 1`,
      [tripId],
    )
    if (planRows.length === 0) return {}
    const plan = budgetPlanFromRow(planRows[0])
    const categoryRows = await db.execute(
      `SELECT * FROM budget_categories WHERE plan_id = ? ORDER BY category`,
      [plan.id],
    )
    return {
      budget_plan: plan,
      budget_categories: categoryRows.map(budgetCategoryFromRow),
    }
  }
}

function destinationFromRow(row: SqliteAdapterRow): PersistedDestination {
  const extra = deserializeExtraFields(row['extra_fields'] as string | null)
  return {
    ...(extra ?? {}),
    id: row['id'] as string,
    trip_id: row['trip_id'] as string,
    name: row['name'] as string,
    ...fromStoredPoint({
      lat: row['lat'] as number,
      lng: row['lng'] as number,
    }),
    country: row['country'] as string | undefined,
    sort_order: row['sort_order'] as number,
  }
}

function dayFromRow(row: SqliteAdapterRow): PersistedDay {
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
    title: row['title'] as string | undefined,
    cities,
    body: row['body'] as string,
  }
}

export function itemFromRow(row: SqliteAdapterRow): PersistedItem {
  const hasLocation = row['location_name'] != null
  const hasCost = row['cost_amount'] != null && row['cost_currency'] != null
  const extra = deserializeExtraFields(row['extra_fields'] as string | null)
  return {
    ...(extra ?? {}),
    id: row['id'] as string,
    day_id: row['day_id'] as string,
    type: row['type'] as PersistedItem['type'],
    name: row['name'] as string,
    time_start: (row['time_start'] as string) ?? undefined,
    time_end: (row['time_end'] as string) ?? undefined,
    duration: (row['duration'] as number) ?? undefined,
    category: (row['category'] as string) ?? undefined,
    booked: row['booked'] != null ? (row['booked'] as number) === 1 : undefined,
    sort_order: row['sort_order'] as number,
    location: hasLocation
      ? withoutNoPlace({
          name: row['location_name'] as string,
          address: (row['location_address'] as string) ?? undefined,
          lat: (row['location_lat'] as number) ?? undefined,
          lng: (row['location_lng'] as number) ?? undefined,
          place_id: (row['location_place_id'] as string) ?? undefined,
        })
      : undefined,
    cost: hasCost
      ? {
          amount: row['cost_amount'] as number,
          currency: row['cost_currency'] as string,
        }
      : undefined,
  }
}

function budgetPlanFromRow(row: SqliteAdapterRow): PersistedBudgetPlan {
  return {
    id: row['id'] as string,
    trip_id: row['trip_id'] as string,
    home_currency: row['home_currency'] as string,
    total_amount: row['total_amount'] as number,
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  }
}

function budgetCategoryFromRow(row: SqliteAdapterRow): PersistedBudgetCategory {
  const rawCategory = row['category']
  return {
    id: row['id'] as string,
    plan_id: row['plan_id'] as string,
    category: isBudgetCategory(rawCategory)
      ? rawCategory
      : ('misc' as BudgetCategory),
    allocated_amount: row['allocated_amount'] as number,
    currency: row['currency'] as string,
  }
}
