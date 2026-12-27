import type { SqliteReader } from '@/shared/db/SqliteAdapter'

/**
 * Keeps the date of a trip through a write that the app makes by itself, such as
 * the coordinates that a route lookup finds. The triggers of migration 11 count
 * each write as an edit of the person, and a backup compares these dates.
 *
 * Call "read" in the check of the transaction, and run "statement" as the last one.
 * The date then comes from the same transaction, so no edit of another tab gets lost.
 *
 * @param tripId SQL that gives the ID of the trip, with its parameters.
 */
export function keepTripDate(tripId: string, params: readonly unknown[]) {
  const saved: unknown[] = [null, null]
  return {
    async read(reader: SqliteReader): Promise<void> {
      const [trip] = await reader.execute(
        `SELECT id, updated_at FROM trips WHERE id = (${tripId})`,
        [...params],
      )
      saved.splice(0, 2, trip?.['updated_at'] ?? null, trip?.['id'] ?? null)
    },
    statement: {
      sql: 'UPDATE trips SET updated_at = ? WHERE id = ?',
      params: saved,
    },
  }
}
