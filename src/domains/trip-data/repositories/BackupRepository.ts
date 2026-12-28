import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import { isExampleTripId } from '@/domains/trip/example-trip'
import { restoreLinks } from '@/domains/sharing/repositories/ShareRepository'
import type { BackupLink } from '../adapters/backup-links'
import { afterRestore } from '@/domains/sharing/models/planned-share'
import type { ISqliteAdapter, SqliteReader } from '@/shared/db/SqliteAdapter'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import type { PersistedRoute } from '@/domains/route/models/persisted'
import { BookingBudgetOverrideRepository } from '@/domains/budget/repositories/BookingBudgetOverrideRepository'
import { ExchangeRateCacheRepository } from '@/domains/budget/repositories/ExchangeRateCacheRepository'
import type {
  PersistedBookingBudgetOverride,
  PersistedExchangeRateCache,
} from '@/domains/budget/models/persisted'
import type { MappedEntities } from '../types/import-types'
import {
  buildInsert,
  buildInsertStatements,
  buildReplaceStatements,
  type SqlStatement,
} from '../builders/statement-builder'

// The backup format holds the budget choices under the name "overrides".
export interface TripBackup extends Omit<
  MappedEntities,
  'booking_budget_overrides'
> {
  routes: PersistedRoute[]
  overrides: PersistedBookingBudgetOverride[]
}

export class BackupRepository {
  private readonly trips: TripRepository
  readonly rates: ExchangeRateCacheRepository
  private readonly routes: RouteRepository
  private readonly overrides: BookingBudgetOverrideRepository

  constructor(private readonly db: ISqliteAdapter) {
    this.trips = new TripRepository(db)
    this.routes = new RouteRepository(db)
    this.rates = new ExchangeRateCacheRepository(db)
    this.overrides = new BookingBudgetOverrideRepository(db)
  }

  async readTrips(
    only?: ReadonlySet<string>,
    skippedTrip?: (name: string) => void,
  ): Promise<TripBackup[]> {
    const result: TripBackup[] = []
    for (const { id, name } of await this.trips.findAll()) {
      if (only && !only.has(id)) continue
      // The trip belongs to another person, and the link brings it back.
      if (isFollowedTripId(id)) continue
      // Nobody needs a copy of the made-up trip.
      if (isExampleTripId(id)) continue
      try {
        result.push(await this.readTrip(id))
      } catch (error) {
        // During restore a failed read must never look like an empty device.
        if (!skippedTrip) throw error
        skippedTrip(name)
      }
    }
    return result
  }

  /**
   * Reads the trip row with its date first. If another window saves a change during
   * the other reads, the date here is the old one, and a later check sees the change.
   */
  private async readTrip(id: string): Promise<TripBackup> {
    const saved = await this.trips.findWithEverything(id)
    if (!saved) throw new Error('The trip changed during backup.')
    const { booking_budget_overrides: overrides = [], ...full } = saved
    const bookings = full.bookings ?? []
    const ids = new Set(bookings.map((booking) => booking.id))
    // Deletes and imports can leave references to old days and stops.
    const days = new Set(full.days.map((day) => day.id))
    const items = new Set(full.items.map((item) => item.id))
    const routes = await this.routes.findByTripId(id)
    return {
      ...full,
      bookings,
      pins: (full.pins ?? []).filter(
        (pin) => pin.day_id === null || days.has(pin.day_id),
      ),
      booking_links: (full.booking_links ?? []).filter((link) =>
        items.has(link.item_id),
      ),
      booking_attachments: full.booking_attachments ?? [],
      routes: routes.filter(
        (route) =>
          items.has(route.from_item_id) &&
          items.has(route.to_item_id) &&
          days.has(route.from_day_id) &&
          days.has(route.to_day_id),
      ),
      overrides: overrides.filter((row) => ids.has(row.booking_id)),
    }
  }

  /** @param kept The trips that stay as they are on the device. */
  async restore(
    trips: TripBackup[],
    replacements: Set<string>,
    rates: PersistedExchangeRateCache[],
    links: readonly BackupLink[] = [],
    kept: ReadonlySet<string> = new Set(),
    check?: (reader: SqliteReader) => Promise<void>,
  ) {
    const changes: SqlStatement[] = []
    for (const trip of trips) {
      const id = trip.trip.id
      changes.push(...orphanDeletes(trip))
      if (replacements.has(id)) {
        // Some adapters do not enable cascading deletes.
        changes.push(
          { sql: 'DELETE FROM routes WHERE trip_id = ?', params: [id] },
          {
            sql: 'DELETE FROM booking_budget_overrides WHERE booking_id IN (SELECT id FROM bookings WHERE trip_id = ?)',
            params: [id],
          },
          {
            sql: 'DELETE FROM budget_categories WHERE plan_id IN (SELECT id FROM budget_plans WHERE trip_id = ?)',
            params: [id],
          },
          ...buildReplaceStatements(id, trip),
        )
      } else {
        changes.push(...buildInsertStatements(trip))
      }
      for (const route of trip.routes)
        changes.push(
          buildInsert(this.routes.tableName, this.routes.toRow(route)),
        )
      for (const override of trip.overrides)
        changes.push(
          buildInsert(this.overrides.tableName, this.overrides.toRow(override)),
        )
      // Each row above sets the date of the trip to now. A restore is no edit, so
      // the trip gets the date of the backup again.
      changes.push({
        sql: 'UPDATE trips SET updated_at = ? WHERE id = ?',
        params: [trip.trip.updated_at, id],
      })
    }
    for (const rate of rates) {
      changes.push({
        sql: `INSERT INTO exchange_rate_cache (base_currency,target_currency,rate,fetched_at) VALUES (?,?,?,?)
          ON CONFLICT(base_currency,target_currency) DO UPDATE SET rate=excluded.rate, fetched_at=excluded.fetched_at
          WHERE excluded.fetched_at > exchange_rate_cache.fetched_at`,
        params: [
          rate.base_currency,
          rate.target_currency,
          rate.rate,
          rate.fetched_at,
        ],
      })
    }
    // A link needs its trip, so the links come last.
    changes.push(
      ...restoreLinks(
        links.map((link) => afterRestore(link, kept.has(link.tripId))),
      ),
    )
    await this.db.executeBatch(changes, check)
  }
}

// Only remove collisions with rows whose parent no longer exists.
// An ID that belongs to another live trip must still fail the transaction.
function orphanDeletes(trip: TripBackup): SqlStatement[] {
  const deletes: SqlStatement[] = []
  for (const booking of trip.bookings) {
    for (const table of [
      'booking_item_links',
      'booking_attachments',
      'booking_budget_overrides',
    ]) {
      deletes.push({
        sql: `DELETE FROM ${table} WHERE booking_id = ? AND NOT EXISTS (SELECT 1 FROM bookings WHERE id = ?)`,
        params: [booking.id, booking.id],
      })
    }
  }
  for (const file of trip.booking_attachments) {
    deletes.push({
      sql: 'DELETE FROM booking_attachments WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bookings WHERE id = booking_attachments.booking_id)',
      params: [file.id],
    })
  }
  for (const item of trip.items) {
    deletes.push({
      sql: 'DELETE FROM items WHERE id = ? AND NOT EXISTS (SELECT 1 FROM days WHERE id = items.day_id)',
      params: [item.id],
    })
  }
  for (const category of trip.budget_categories ?? []) {
    deletes.push({
      sql: 'DELETE FROM budget_categories WHERE id = ? AND NOT EXISTS (SELECT 1 FROM budget_plans WHERE id = budget_categories.plan_id)',
      params: [category.id],
    })
  }
  return deletes
}
