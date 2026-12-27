import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import {
  isWaiting,
  type PlannedShare,
  type QueuedPublish,
} from '@/domains/sharing/models/planned-share'
import { fromBase64, toBase64 } from '@/domains/sharing/services/base64'

const COLUMNS = [
  'id',
  'link_secret',
  'version',
  'booking_codes',
  'costs',
  'notes',
  'checked_lines',
  'published_digest',
  'published_at',
  'pending_version',
  'pending_body',
  'pending_digest',
  'pending_at',
  'queued_files',
  'queued_digest',
  'queued_at',
  'stop_state',
] as const

const SAVE = `INSERT OR REPLACE INTO shares (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`

function toValues(share: PlannedShare): unknown[] {
  const { switches, published, pending, queued } = share
  return [
    share.tripId,
    share.linkSecret,
    share.version,
    Number(switches.bookingCodes),
    Number(switches.costs),
    Number(switches.notes),
    JSON.stringify(share.checkedLines),
    published?.digest ?? null,
    published?.at ?? null,
    pending?.version ?? null,
    pending ? toBase64(pending.body) : null,
    pending?.digest ?? null,
    pending?.at ?? null,
    queued ? JSON.stringify(queued.files) : null,
    queued?.digest ?? null,
    queued?.at ?? null,
    share.stop,
  ]
}

function fromRow(row: SqliteAdapterRow): PlannedShare {
  const text = (name: (typeof COLUMNS)[number]) => row[name] as string
  return {
    tripId: text('id'),
    linkSecret: text('link_secret'),
    version: Number(row['version']),
    switches: {
      bookingCodes: row['booking_codes'] === 1,
      costs: row['costs'] === 1,
      notes: row['notes'] === 1,
    },
    checkedLines: JSON.parse(text('checked_lines')) as string[],
    published:
      row['published_digest'] == null
        ? null
        : { digest: text('published_digest'), at: text('published_at') },
    pending:
      row['pending_body'] == null
        ? null
        : {
            version: Number(row['pending_version']),
            body: fromBase64(text('pending_body')),
            digest: text('pending_digest'),
            at: text('pending_at'),
          },
    queued:
      row['queued_files'] == null
        ? null
        : {
            files: JSON.parse(text('queued_files')) as QueuedPublish['files'],
            digest: text('queued_digest'),
            at: text('queued_at'),
          },
    stop: (row['stop_state'] ?? null) as PlannedShare['stop'],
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
