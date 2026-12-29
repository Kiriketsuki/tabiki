import { registerPlugin } from '@capacitor/core'
import type { PhoneDecisions } from '@/shared/phone-choices'
import { SerialSqlite } from './SerialSqlite'
import type { ISqliteAdapter, SqliteAdapterRow } from './SqliteAdapter'

type PhoneValue = string | number | null

interface Opened {
  readonly check?: string
  readonly skipCleanup?: boolean
  readonly filesLeft?: boolean
}

interface PhoneRows {
  readonly columns: readonly string[]
  readonly rows: ReadonlyArray<readonly PhoneValue[]>
}

/**
 * The part of the phone app that holds the database: TripDatabasePlugin.java and
 * TripDatabasePlugin.swift. It opens one connection, and it runs one statement.
 */
export interface TripDatabase {
  /** Closes an older connection first. SQLite then takes back its half save. */
  open(): Promise<void | Opened>
  checked(call: { readonly id: string }): Promise<void>
  run(call: {
    readonly sql: string
    readonly values: readonly PhoneValue[]
  }): Promise<PhoneRows>
  delete(call?: { revision: string; signOut: boolean }): Promise<void | {
    readonly filesLeft?: boolean
    readonly full?: boolean
  }>
}

export const tripDatabase = registerPlugin<TripDatabase & PhoneDecisions>(
  'TripDatabase',
)

/**
 * The rules of the connection. They stay outside of a transaction, because SQLite
 * ignores `foreign_keys` inside it. The three rules after it make each save safe when the phone
 * loses its power: SQLite waits until the save is really on the disk. FULL is not
 * enough with this journal, because the end of a save removes a file, and only EXTRA
 * also waits for that (https://sqlite.org/pragma.html#pragma_synchronous). Android
 * ignores `fullfsync`, which is for the iPhone.
 */
const RULES = [
  // Android can start a new screen before the old one closed its connection.
  'PRAGMA busy_timeout = 5000',
  'PRAGMA foreign_keys = ON',
  'PRAGMA journal_mode = DELETE',
  'PRAGMA synchronous = EXTRA',
  'PRAGMA fullfsync = ON',
]

function toPhone(value: unknown): PhoneValue {
  if (value === undefined || value === null) return null
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  throw new TypeError(
    `The database cannot hold a value of type ${typeof value}.`,
  )
}

/** The trips in the SQLite database of the phone, which the system does not clean. */
export class PhoneSqliteAdapter extends SerialSqlite implements ISqliteAdapter {
  #isOpen = false
  #opened?: Opened

  get ticketCheck() {
    return this.#opened
  }

  async checkedTickets(id: string): Promise<void> {
    if (this.#opened?.check !== id) return
    await this.phone.checked({ id })
    this.#opened = undefined
  }

  constructor(private readonly phone: TripDatabase = tripDatabase) {
    super()
  }

  async init(): Promise<void> {
    if (this.#isOpen) return
    // Capacitor for Android can send the first answer of a page to the page before it, and
    // then the start waits for ever (https://github.com/ionic-team/capacitor/issues/8616).
    // The answer to a second call always arrives, and it also reports a failure.
    void this.phone.open().catch(() => undefined)
    this.#opened = (await this.phone.open()) ?? undefined
    for (const rule of RULES) await this.run(rule)
    const [row] = await this.run('PRAGMA foreign_keys')
    if (row?.['foreign_keys'] !== 1) {
      throw new Error('The database does not protect the links of a trip.')
    }
    this.#isOpen = true
  }

  /** Only wa-sqlite has such a number, and only for its own tools. */
  getDatabase(): number {
    throw new Error('The database of the phone has no handle.')
  }

  protected assertReady(): void {
    if (!this.#isOpen) {
      throw new Error(
        'PhoneSqliteAdapter.init() must be awaited before querying.',
      )
    }
  }

  protected async run(
    sql: string,
    params: unknown[] = [],
  ): Promise<SqliteAdapterRow[]> {
    const { columns, rows } = await this.phone.run({
      sql,
      values: params.map(toPhone),
    })
    return rows.map((row) =>
      Object.fromEntries(
        columns.map((column, index) => [column, row[index] ?? null]),
      ),
    )
  }
}
