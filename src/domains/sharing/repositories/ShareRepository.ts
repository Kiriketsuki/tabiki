import type {
  ISqliteAdapter,
  SqliteAdapterRow,
  SqliteReader,
} from '@/shared/db/SqliteAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import {
  isMaybeOpen,
  isOtherLink,
  otherLinkId,
  tripOfLink,
  type PlannedShare,
  type SavedLink,
} from '@/domains/sharing/models/planned-share'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'
import { fromBase64, toBase64 } from '@/domains/sharing/services/base64'

interface Statement {
  readonly sql: string
  readonly params: unknown[]
}

/** A link of a backup without a place, with the name of its trip. */
export interface OtherLink {
  readonly id: string
  readonly tripName: string
  readonly isStopping: boolean
}

/** What one step does to the row. Without `save` and `remove`, it only reads. */
export interface ShareStep<T> {
  readonly result: T
  readonly save?: PlannedShare
  readonly remove?: boolean
}

/** Reads inside the same transaction. */
export interface TripReader {
  exists(): Promise<boolean>
  /** A test day changed the plan, and the real one lies outside the trip. */
  holdsTestPlan(): Promise<boolean>
  read(): Promise<FullTrip | null>
}

export type ShareDecision<T> = (
  share: PlannedShare | null,
  trip: TripReader,
) => Promise<ShareStep<T>> | ShareStep<T>

/** The only place that keeps the state of a share. The tests have one in memory. */
export interface ShareTable {
  find(tripId: string): Promise<PlannedShare | null>
  findAll(): Promise<readonly PlannedShare[]>
  /** The shares whose trip is gone. The other links of a backup are not here. */
  findOrphans(): Promise<readonly string[]>
  /**
   * Reads the row, lets `decide` look at it and saves the answer, all in one
   * transaction. No other window can come between.
   */
  transact<T>(tripId: string, decide: ShareDecision<T>): Promise<T>
  /** Takes the next ticket for each share and withdraws all that waits. */
  withdrawAll(): Promise<void>
}

const COLUMNS = [
  'id',
  'link_secret',
  'ticket',
  'version',
  'server_mark',
  'stop_state',
  'switches',
  'checked_lines',
  'sent',
  'planner',
  'queued',
  'pending',
] as const

const SAVE = `INSERT OR REPLACE INTO shares (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`

const toJson = (value: unknown): string | null =>
  value === null ? null : JSON.stringify(value)

function toValues(share: PlannedShare): unknown[] {
  const { pending } = share
  return [
    share.tripId,
    share.linkSecret,
    share.ticket,
    share.version,
    share.serverMark,
    share.stop,
    toJson(share.switches),
    toJson(share.checkedLines),
    toJson(share.sent),
    toJson(share.planner),
    toJson(share.queued),
    toJson(pending && { ...pending, body: toBase64(pending.body) }),
  ]
}

function fromRow(row: SqliteAdapterRow): PlannedShare {
  const json = <T>(name: (typeof COLUMNS)[number]): T =>
    JSON.parse((row[name] as string | null) ?? 'null') as T
  const pending = json<
    | (Omit<NonNullable<PlannedShare['pending']>, 'body'> & { body: string })
    | null
  >('pending')
  return {
    tripId: row['id'] as string,
    linkSecret: row['link_secret'] as string,
    ticket: Number(row['ticket']),
    version: Number(row['version']),
    serverMark: (row['server_mark'] as string | null) ?? null,
    stop: (row['stop_state'] ?? null) as PlannedShare['stop'],
    switches: json('switches'),
    checkedLines: json('checked_lines'),
    sent: json('sent'),
    planner: json('planner'),
    queued: json('queued'),
    pending: pending && { ...pending, body: fromBase64(pending.body) },
  }
}

/**
 * Brings a link of a backup back. The link of the device stays, because the group can
 * have it. Only a row that nobody used gives way, or one whose link is stopped. A link
 * without a trip comes back only to end.
 */
function placeLink(link: SavedLink): Statement {
  const share = { ...link, ticket: 1, queued: null, pending: null }
  // Only a separate link of this same trip can move into its place.
  const prefix = otherLinkId(share.tripId, '')
  const changes = COLUMNS.filter((name) => name !== 'id' && name !== 'ticket')
    .map((name) => `${name} = excluded.${name}`)
    .join(', ')
  return {
    sql: `INSERT INTO shares (${COLUMNS.join(', ')})
      SELECT ${COLUMNS.map(() => '?').join(', ')}
      WHERE (? = 'waiting' OR EXISTS (SELECT 1 FROM trips WHERE id = ?))
        AND NOT EXISTS (SELECT 1 FROM shares
          WHERE link_secret = ? AND id <> ?
            AND (stop_state IS NOT NULL OR instr(id, ?) <> 1
              OR instr(substr(id, length(?) + 1), ':') <> 0))
      ON CONFLICT (id) DO UPDATE SET ticket = shares.ticket + 1, ${changes}
      WHERE (shares.version = 0 AND shares.sent = '[]'
          AND shares.queued IS NULL AND shares.stop_state IS NULL)
        OR (shares.stop_state = 'done' AND excluded.stop_state IS NOT 'done'
          AND shares.link_secret <> excluded.link_secret)`,
    params: [
      ...toValues(share),
      share.stop,
      share.tripId,
      share.linkSecret,
      share.tripId,
      prefix,
      prefix,
    ],
  }
}

/** Keeps an open link that found no place, so that the planner can still stop it. */
function keepOtherLink(link: SavedLink): Statement {
  const { tripId } = link
  const id = isOtherLink(tripId)
    ? tripId
    : otherLinkId(tripId, generateNanoid())
  const share = { ...link, tripId: id, ticket: 1, queued: null, pending: null }
  return {
    sql: `INSERT OR IGNORE INTO shares (${COLUMNS.join(', ')})
      SELECT ${COLUMNS.map(() => '?').join(', ')}
      WHERE NOT EXISTS (SELECT 1 FROM shares WHERE link_secret = ?)
        AND (? OR EXISTS (SELECT 1 FROM shares WHERE id = ?))`,
    params: [
      ...toValues(share),
      link.linkSecret,
      isOtherLink(tripId) ? 1 : 0,
      tripId,
    ],
  }
}

/** A trip took this link, so no window can offer to stop it any more. */
const DROP_PLACED: Statement = {
  sql: `DELETE FROM shares WHERE id LIKE 'other:%' AND stop_state IS NULL
    AND link_secret IN (SELECT link_secret FROM shares WHERE id NOT LIKE 'other:%')`,
  params: [],
}

/** The links of a backup, in the transaction that restores its trips. */
export function restoreLinks(links: readonly SavedLink[]): Statement[] {
  if (!links.length) return []
  const open = links.filter(isMaybeOpen)
  return [
    ...links.filter(({ tripId }) => !isOtherLink(tripId)).map(placeLink),
    DROP_PLACED,
    ...open.map(keepOtherLink),
  ]
}

async function findIn(
  db: SqliteReader,
  tripId: string,
): Promise<PlannedShare | null> {
  const rows = await db.execute(`SELECT * FROM shares WHERE id = ?`, [tripId])
  return rows.length > 0 ? fromRow(rows[0]) : null
}

export class ShareRepository implements ShareTable {
  constructor(private readonly db: ISqliteAdapter) {}

  find(tripId: string): Promise<PlannedShare | null> {
    return findIn(this.db, tripId)
  }

  async findAll(): Promise<readonly PlannedShare[]> {
    return (await this.db.execute(`SELECT * FROM shares`)).map(fromRow)
  }

  /** The links of a backup that the planner can still stop here. */
  async findOtherLinks(): Promise<readonly OtherLink[]> {
    const shares = (await this.findAll()).filter(({ tripId }) =>
      isOtherLink(tripId),
    )
    if (!shares.length) return []
    const trips = await this.db.execute(`SELECT id, name FROM trips`)
    const names = new Map(trips.map(({ id, name }) => [id, String(name)]))
    return shares.map(({ tripId: id, stop }) => ({
      id,
      tripName: names.get(tripOfLink(id)) ?? 'A deleted trip',
      isStopping: stop !== null,
    }))
  }

  async findOrphans(): Promise<readonly string[]> {
    const rows = await this.db.execute(
      `SELECT id FROM shares
        WHERE id NOT IN (SELECT id FROM trips) AND id NOT LIKE 'other:%'`,
    )
    return rows.map((row) => row['id'] as string)
  }

  async transact<T>(tripId: string, decide: ShareDecision<T>): Promise<T> {
    // The check runs first and fills this list. The adapter then runs the list in the
    // same transaction. The first read locks out each other window.
    const statements: { sql: string; params?: unknown[] }[] = []
    let result: unknown
    await this.db.executeBatch(statements, async (db) => {
      const step = await decide(await findIn(db, tripId), {
        exists: async () =>
          (await db.execute(`SELECT 1 FROM trips WHERE id = ?`, [tripId]))
            .length > 0,
        holdsTestPlan: () =>
          new PlanSnapshotRepository(db as ISqliteAdapter).holdsTestPlan(
            tripId,
          ),
        read: () =>
          new TripRepository(db as ISqliteAdapter).findWithEverything(tripId),
      })
      result = step.result
      if (step.save) {
        statements.push({ sql: SAVE, params: toValues(step.save) })
      }
      if (step.remove) {
        statements.push({
          sql: `DELETE FROM shares WHERE id = ?`,
          params: [tripId],
        })
      }
    })
    return result as T
  }

  async withdrawAll(): Promise<void> {
    await this.db.executeBatch([
      {
        sql: `UPDATE shares SET ticket = ticket + 1, queued = NULL, pending = NULL`,
      },
    ])
  }
}
