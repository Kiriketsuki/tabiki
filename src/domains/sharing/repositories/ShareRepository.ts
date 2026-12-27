import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import {
  isWaiting,
  type PendingPublish,
  type PlannedShare,
} from '@/domains/sharing/models/planned-share'
import { fromBase64, toBase64 } from '@/domains/sharing/services/base64'

const COLUMNS = [
  'id',
  'link_secret',
  'version',
  'last_from_other',
  'stop_state',
  'switches',
  'checked_lines',
  'planner',
  'published',
  'pending',
  'queued',
] as const

const SAVE = `INSERT OR REPLACE INTO shares (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`

const toJson = (value: unknown): string | null =>
  value === null ? null : JSON.stringify(value)

function toValues(share: PlannedShare): unknown[] {
  const { pending } = share
  return [
    share.tripId,
    share.linkSecret,
    share.version,
    Number(share.lastFromOther),
    share.stop,
    toJson(share.switches),
    toJson(share.checkedLines),
    toJson(share.planner),
    toJson(share.published),
    toJson(pending && { ...pending, body: toBase64(pending.body) }),
    toJson(share.queued),
  ]
}

function fromRow(row: SqliteAdapterRow): PlannedShare {
  const json = <T>(name: (typeof COLUMNS)[number]): T =>
    JSON.parse((row[name] as string | null) ?? 'null') as T
  const pending = json<(PendingPublish & { body: string }) | null>('pending')
  return {
    tripId: row['id'] as string,
    linkSecret: row['link_secret'] as string,
    version: Number(row['version']),
    lastFromOther: row['last_from_other'] === 1,
    stop: (row['stop_state'] ?? null) as PlannedShare['stop'],
    switches: json('switches'),
    checkedLines: json('checked_lines'),
    planner: json('planner'),
    published: json('published'),
    pending: pending && { ...pending, body: fromBase64(pending.body) },
    queued: json('queued'),
  }
}

export class ShareRepository {
  constructor(private readonly db: ISqliteAdapter) {}

  async find(tripId: string): Promise<PlannedShare | null> {
    const rows = await this.db.execute(`SELECT * FROM shares WHERE id = ?`, [
      tripId,
    ])
    return rows.length > 0 ? fromRow(rows[0]) : null
  }

  /** Finds each share with a publish or a stop that the server did not confirm. */
  async findWaiting(): Promise<PlannedShare[]> {
    const rows = await this.db.execute(`SELECT * FROM shares`)
    return rows.map(fromRow).filter(isWaiting)
  }

  async save(share: PlannedShare): Promise<PlannedShare> {
    await this.db.executeBatch([{ sql: SAVE, params: toValues(share) }])
    return share
  }
}
