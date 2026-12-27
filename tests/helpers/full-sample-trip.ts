import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { TripFolder } from '@/lib/trkip-format'
import { parseFolder } from '@/lib/trkip-format'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { readSampleFiles } from './app-database'

export const TRIP = 'portugal-sample'
export const OTHER_TRIP = 'other-trip'

const NOW = '2027-01-01T00:00:00.000Z'

export function readSampleFolder(): TripFolder {
  const { data } = parseFolder(readSampleFiles())
  if (!data) throw new Error('The sample trip does not parse.')
  return data
}

export function importService(db: ISqliteAdapter): ImportService {
  const trips = new TripRepository(db)
  return new ImportService(
    db,
    (slug) => trips.findWithEverything(slug),
    async (slug) => (await trips.findById(slug)) !== null,
  )
}

/**
 * Saves the sample trip with at least one row in each table that belongs to a
 * trip, and a small second trip that no test may change.
 */
export async function saveFullSampleTrip(db: ISqliteAdapter): Promise<void> {
  const result = await importService(db).importTrip(readSampleFiles())
  if (result.status !== 'success') throw new Error(JSON.stringify(result))

  const day = `(SELECT id FROM days WHERE trip_id = '${TRIP}' AND day_number = 1)`
  const route = (id: string, from: string, to: string): string =>
    `INSERT INTO routes VALUES ('${id}', '${TRIP}', '${from}', '${to}', ${day}, ${day},
       'walk', 1, 125, 90, NULL, 'ors', 0, 0, '${NOW}', '${NOW}')`
  const statements = [
    `INSERT INTO trip_tags VALUES ('${TRIP}', 'sample')`,
    `INSERT INTO booking_item_links VALUES ('sample-flight-out', 'arrive-lisbon')`,
    `INSERT INTO booking_item_links VALUES ('sample-hotel-lisbon', 'drop-bags')`,
    `INSERT INTO booking_attachments VALUES ('ticket', 'sample-flight-out', 'document',
       'ticket.pdf', 'application/pdf', 'sample-flight-out/ticket.pdf', NULL, 3, '${NOW}')`,
    `INSERT INTO booking_budget_overrides VALUES ('sample-flight-out', 1, 'misc', '${NOW}')`,
    `INSERT INTO pins VALUES ('day-pin', '${TRIP}', 'user', ${day}, 0, 38.7, -9.1,
       'Kiosk', NULL, NULL, NULL, '${NOW}', '${NOW}')`,
    `INSERT INTO pins VALUES ('trip-pin', '${TRIP}', 'poi', NULL, 1, 41.1, -8.6,
       'Viewpoint', NULL, NULL, NULL, '${NOW}', '${NOW}')`,
    route('route-1', 'arrive-lisbon', 'metro-to-hotel'),
    route('route-2', 'metro-to-hotel', 'drop-bags'),
    `INSERT INTO budget_plans VALUES ('plan', '${TRIP}', 'SGD', 2500, '${NOW}', '${NOW}')`,
    `INSERT INTO budget_categories VALUES ('plan-hotels', 'plan', 'hotels', 700, 'SGD')`,
    `INSERT INTO budget_categories VALUES ('plan-food', 'plan', 'food', 300, 'SGD')`,
    `INSERT INTO exchange_rate_cache VALUES ('EUR', 'SGD', 1.45, '${NOW}')`,

    `INSERT INTO trips VALUES ('${OTHER_TRIP}', '1.0', 'Other Trip', '2028-01-01',
       '2028-01-02', 'SGD', 'planning', '', NULL, '${NOW}', '${NOW}')`,
    `INSERT INTO destinations VALUES ('other-place', '${OTHER_TRIP}', 'Faro', 37, -7.9, 'PT', 0, NULL)`,
    `INSERT INTO trip_tags VALUES ('${OTHER_TRIP}', 'other')`,
    `INSERT INTO days VALUES ('other-day', '${OTHER_TRIP}', '1.0', '2028-01-01', 1, NULL, NULL, '', NULL)`,
    ...['other-stop-1', 'other-stop-2'].map(
      (id, index) =>
        `INSERT INTO items (id, day_id, type, name, sort_order) VALUES ('${id}', 'other-day', 'activity', '${id}', ${index})`,
    ),
    `INSERT INTO bookings (id, trip_id, type, name, extra_fields, created_at, updated_at)
       VALUES ('other-booking', '${OTHER_TRIP}', 'generic', 'Other', '{"details":{"custom_fields":{}}}', '${NOW}', '${NOW}')`,
    `INSERT INTO booking_item_links VALUES ('other-booking', 'other-stop-1')`,
    `INSERT INTO booking_attachments VALUES ('other-file', 'other-booking', 'photo',
       'a.png', 'image/png', 'other-booking/a.png', NULL, 3, '${NOW}')`,
    `INSERT INTO booking_budget_overrides VALUES ('other-booking', 1, NULL, '${NOW}')`,
    `INSERT INTO pins VALUES ('other-pin', '${OTHER_TRIP}', 'user', 'other-day', 0, 37, -7.9,
       NULL, NULL, NULL, NULL, '${NOW}', '${NOW}')`,
    `INSERT INTO routes VALUES ('other-route', '${OTHER_TRIP}', 'other-stop-1', 'other-stop-2',
       'other-day', 'other-day', 'walk', 0, 1, 1, NULL, 'ors', 0, 0, '${NOW}', '${NOW}')`,
    `INSERT INTO budget_plans VALUES ('other-plan', '${OTHER_TRIP}', 'SGD', 10, '${NOW}', '${NOW}')`,
    `INSERT INTO budget_categories VALUES ('other-plan-food', 'other-plan', 'food', 10, 'SGD')`,
  ]
  await db.executeBatch(statements.map((sql) => ({ sql })))
}
