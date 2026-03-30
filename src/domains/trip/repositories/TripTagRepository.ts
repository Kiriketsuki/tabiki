import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

export class TripTagRepository {
  constructor(private readonly db: ISqliteAdapter) {}

  async findByTripId(tripId: string): Promise<string[]> {
    const rows = await this.db.execute(
      `SELECT tag FROM trip_tags WHERE trip_id = ? ORDER BY tag`,
      [tripId],
    )
    return rows.map((r) => r['tag'] as string)
  }

  async replaceForTrip(tripId: string, tags: string[]): Promise<void> {
    const statements: Array<{ sql: string; params?: unknown[] }> = [
      { sql: `DELETE FROM trip_tags WHERE trip_id = ?`, params: [tripId] },
    ]

    for (const tag of tags) {
      statements.push({
        sql: `INSERT INTO trip_tags (trip_id, tag) VALUES (?, ?)`,
        params: [tripId, tag],
      })
    }

    await this.db.executeBatch(statements)
  }

  async findTripsByTag(tag: string): Promise<string[]> {
    const rows = await this.db.execute(
      `SELECT trip_id FROM trip_tags WHERE tag = ? ORDER BY trip_id`,
      [tag],
    )
    return rows.map((r) => r['trip_id'] as string)
  }
}
