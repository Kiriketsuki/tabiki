import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'
import { toStoredPoint } from '@/shared/point'
import type { DestinationChanges } from '../destination-drafts'
import type { PersistedDay } from '../models/persisted'

const plain = (name: string) => name.trim().toLowerCase()

/**
 * Writes only the destinations that the person changed. The fields that the form
 * does not show, and the changes from another window, stay.
 */
export function destinationStatements(
  tripId: string,
  days: readonly PersistedDay[],
  { add, change, removeIds, renames }: DestinationChanges,
): { sql: string; params: unknown[] }[] {
  const newNames = new Map(renames.map(({ from, to }) => [plain(from), to]))
  const renamed = days.filter(({ cities }) =>
    cities?.some((city) => newNames.has(plain(city))),
  )
  return [
    ...renamed.map(({ id, cities = [] }) => ({
      sql: 'UPDATE days SET cities = ? WHERE id = ? AND trip_id = ?',
      params: [
        JSON.stringify(cities.map((city) => newNames.get(plain(city)) ?? city)),
        id,
        tripId,
      ],
    })),
    ...removeIds.map((id) => ({
      sql: 'DELETE FROM destinations WHERE id = ? AND trip_id = ?',
      params: [id, tripId],
    })),
    ...change.map(({ id, name, country, ...place }) => {
      const { lat, lng } = toStoredPoint(place)
      return {
        sql: `UPDATE destinations SET name = ?, country = ?, lat = ?, lng = ?
              WHERE id = ? AND trip_id = ?`,
        params: [name, country ?? null, lat, lng, id, tripId],
      }
    }),
    ...add.map(({ name, country, ...place }) => {
      const { lat, lng } = toStoredPoint(place)
      return {
        sql: `INSERT INTO destinations
                (id, trip_id, name, country, lat, lng, sort_order)
              SELECT ?, ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), -1) + 1
              FROM destinations WHERE trip_id = ?`,
        params: [
          generateNanoid(),
          tripId,
          name,
          country ?? null,
          lat,
          lng,
          tripId,
        ],
      }
    }),
  ]
}
