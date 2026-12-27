import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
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

export interface TripBackup extends MappedEntities {
  routes: PersistedRoute[]
  overrides: PersistedBookingBudgetOverride[]
}

export class BackupRepository {
  readonly trips: TripRepository
  readonly rates: ExchangeRateCacheRepository
  private readonly routes: RouteRepository
  private readonly overrides: BookingBudgetOverrideRepository

  constructor(private readonly db: ISqliteAdapter) {
    this.trips = new TripRepository(db)
    this.routes = new RouteRepository(db)
    this.rates = new ExchangeRateCacheRepository(db)
    this.overrides = new BookingBudgetOverrideRepository(db)
  }

  async readTrips(): Promise<TripBackup[]> {
    const result: TripBackup[] = []
    const overrides = await this.overrides.findAll()
    for (const { id } of await this.trips.findAll()) {
      const full = await this.trips.findWithEverything(id)
      if (!full) throw new Error('The trip changed during backup.')
      const bookings = full.bookings ?? []
      const ids = new Set(bookings.map((booking) => booking.id))
      result.push({
        ...full,
        bookings,
        pins: full.pins ?? [],
        booking_links: full.booking_links ?? [],
        booking_attachments: full.booking_attachments ?? [],
        routes: await this.routes.findByTripId(id),
        overrides: overrides.filter((row) => ids.has(row.booking_id)),
      })
    }
    return result
  }

  async restore(
    trips: TripBackup[],
    replacements: Set<string>,
    rates: PersistedExchangeRateCache[],
  ) {
    const changes: SqlStatement[] = []
    for (const trip of trips) {
      const id = trip.trip.id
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
    await this.db.executeBatch(changes)
  }
}
