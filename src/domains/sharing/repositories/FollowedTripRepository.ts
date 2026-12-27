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

/** Another tab already saved this version or a newer one. */
export class OutdatedVersionError extends Error {}

export class FollowedTripRepository {
  constructor(private readonly db: ISqliteAdapter) {}

  async find(tripId: string): Promise<FollowedTrip | null> {
    const rows = await this.db.execute(
      `SELECT * FROM followed_trips WHERE id = ?`,
      [tripId],
    )
    return rows.length > 0 ? fromRow(rows[0]) : null
  }

  async findAll(): Promise<FollowedTrip[]> {
    const rows = await this.db.execute(`SELECT * FROM followed_trips`)
    return rows.map(fromRow)
  }

  /** The server answered, and this phone has its last version. */
  async saveCheck(tripId: string, checkedAt: string): Promise<void> {
    await this.db.execute(
      `UPDATE followed_trips SET checked_at = ? WHERE id = ?`,
      [checkedAt, tripId],
    )
  }

  /**
   * Replaces the whole trip in one transaction. The lock opens at the start and
   * closes at the end, so a page that dies in between leaves a locked old trip.
   */
  async replace(
    followed: FollowedTrip,
    entities: MappedEntities,
    { isUpdate = false } = {},
  ): Promise<void> {
    const { tripId, version } = followed
    await this.db.executeBatch(
      [
        save(followed, true),
        ...buildReplaceStatements(tripId, entities),
        save(followed, false),
      ],
      // The check runs inside the transaction, so no other tab can come between.
      async (db) => {
        const [row] = await db.execute(
          `SELECT version FROM followed_trips WHERE id = ?`,
          [tripId],
        )
        // An update must not bring back a trip that went away meanwhile.
        const isGone = isUpdate && !row
        if (isGone || (row && Number(row['version']) >= version)) {
          throw new OutdatedVersionError()
        }
      },
    )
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
