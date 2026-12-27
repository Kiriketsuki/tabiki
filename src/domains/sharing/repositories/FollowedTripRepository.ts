import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import {
  buildReplaceStatements,
  type SqlStatement,
} from '@/domains/trip-data/builders/statement-builder'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import type { FollowedTrip } from '@/domains/sharing/models/followed-trip'

const SAVE = `INSERT OR REPLACE INTO followed_trips
  (id, link_secret, version, published_at, checked_at, is_open)
  VALUES (?, ?, ?, ?, ?, ?)`

function save(followed: FollowedTrip, isOpen: boolean): SqlStatement {
  const { tripId, linkSecret, version, publishedAt, checkedAt } = followed
  return {
    sql: SAVE,
    params: [
      tripId,
      linkSecret,
      version,
      publishedAt,
      checkedAt,
      Number(isOpen),
    ],
  }
}

function fromRow(row: SqliteAdapterRow): FollowedTrip {
  return {
    tripId: row['id'] as string,
    linkSecret: row['link_secret'] as string,
    version: Number(row['version']),
    publishedAt: (row['published_at'] as string | null) ?? null,
    checkedAt: row['checked_at'] as string,
  }
}

export class FollowedTripRepository {
  constructor(private readonly db: ISqliteAdapter) {}

  async find(tripId: string): Promise<FollowedTrip | null> {
    const rows = await this.db.execute(
      `SELECT * FROM followed_trips WHERE id = ?`,
      [tripId],
    )
    return rows.length > 0 ? fromRow(rows[0]) : null
  }

  /**
   * Replaces the whole trip in one transaction. The lock opens at the start and
   * closes at the end, so a page that dies in between leaves a locked old trip.
   */
  async replace(
    followed: FollowedTrip,
    entities: MappedEntities,
  ): Promise<void> {
    await this.db.executeBatch([
      save(followed, true),
      ...buildReplaceStatements(followed.tripId, entities),
      save(followed, false),
    ])
  }

  /** Deletes the trip from this phone, for example after a stop. */
  async remove(tripId: string): Promise<void> {
    await this.db.executeBatch([
      {
        sql: `UPDATE followed_trips SET is_open = 1 WHERE id = ?`,
        params: [tripId],
      },
      { sql: `DELETE FROM trips WHERE id = ?`, params: [tripId] },
      { sql: `DELETE FROM followed_trips WHERE id = ?`, params: [tripId] },
    ])
  }
}
