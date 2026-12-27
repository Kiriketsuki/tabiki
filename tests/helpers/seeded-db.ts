import { resolve } from 'node:path'
import type { Page } from 'playwright'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'

export type SeedRow = Record<string, unknown>

export interface SeedData {
  readonly trips: readonly SeedRow[]
  readonly days: readonly SeedRow[]
  readonly items: readonly SeedRow[]
  readonly destinations?: readonly SeedRow[]
  readonly trip_tags?: readonly SeedRow[]
  readonly bookings?: readonly SeedRow[]
  readonly booking_item_links?: readonly SeedRow[]
  readonly booking_attachments?: readonly SeedRow[]
  readonly pins?: readonly SeedRow[]
  readonly budget_plans?: readonly SeedRow[]
  readonly budget_categories?: readonly SeedRow[]
  readonly booking_budget_overrides?: readonly SeedRow[]
  readonly exchange_rate_cache?: readonly SeedRow[]
}

export type SeedTables = Record<string, SeedRow[]>

export const TABLES_STORAGE_KEY = '__trkip_e2e_tables__'
const INIT_SCRIPT_CONFIG_KEY = '__trkip_e2e_seed__'
const SEEDED_DB_BROWSER_SCRIPT = resolve(
  process.cwd(),
  'tests/helpers/seeded-db-browser.js',
)

function cloneRow(row: SeedRow): SeedRow {
  return { ...row }
}

function cloneTables(tables: SeedTables): SeedTables {
  return Object.fromEntries(
    Object.entries(tables).map(([name, rows]) => [name, rows.map(cloneRow)]),
  ) as SeedTables
}

export function buildSeedTables(
  seed: Partial<SeedData> | SeedTables,
): SeedTables {
  return {
    trips: [...(seed.trips ?? [])].map(cloneRow),
    days: [...(seed.days ?? [])].map(cloneRow),
    items: [...(seed.items ?? [])].map(cloneRow),
    destinations: [...(seed.destinations ?? [])].map(cloneRow),
    trip_tags: [...(seed.trip_tags ?? [])].map(cloneRow),
    bookings: [...(seed.bookings ?? [])].map(cloneRow),
    booking_item_links: [...(seed.booking_item_links ?? [])].map(cloneRow),
    booking_attachments: [...(seed.booking_attachments ?? [])].map(cloneRow),
    pins: [...(seed.pins ?? [])].map(cloneRow),
    budget_plans: [...(seed.budget_plans ?? [])].map(cloneRow),
    budget_categories: [...(seed.budget_categories ?? [])].map(cloneRow),
    booking_budget_overrides: [...(seed.booking_budget_overrides ?? [])].map(
      cloneRow,
    ),
    exchange_rate_cache: [...(seed.exchange_rate_cache ?? [])].map(cloneRow),
  }
}

function normalizeSql(sql: string): string {
  return sql.trim().replace(/\s+/g, ' ')
}

function splitTopLevel(input: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''

  for (const char of input) {
    if (char === '(') depth += 1
    if (char === ')') depth = Math.max(depth - 1, 0)

    if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }

    current += char
  }

  if (current.trim()) {
    parts.push(current.trim())
  }

  return parts
}

function parseLiteral(raw: string): unknown {
  const trimmed = raw.trim()
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1)
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed)
  }
  return trimmed
}

function compareText(value: unknown): string {
  if (typeof value === 'string') return value
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value)
  }
  return JSON.stringify(value) ?? ''
}

function compareValues(left: unknown, right: unknown): number {
  if (left == null && right == null) return 0
  if (left == null) return 1
  if (right == null) return -1

  if (typeof left === 'number' && typeof right === 'number') {
    return left - right
  }

  return compareText(left).localeCompare(compareText(right))
}

function buildPredicate(
  whereClause: string,
  params: readonly unknown[],
): (row: SeedRow) => boolean {
  const conditions = whereClause
    .split(/\s+AND\s+/i)
    .map((condition) => condition.trim())
  let cursor = 0

  const predicates = conditions.map((condition) => {
    const inMatch = condition.match(/^(\w+)\s+IN\s*\(([^)]+)\)$/i)
    if (inMatch) {
      const column = inMatch[1]
      const placeholderCount = (inMatch[2].match(/\?/g) ?? []).length
      const values = params.slice(cursor, cursor + placeholderCount)
      cursor += placeholderCount
      return (row: SeedRow) => values.includes(row[column])
    }

    const eqMatch = condition.match(/^(\w+)\s*=\s*\?$/i)
    if (eqMatch) {
      const column = eqMatch[1]
      const value = params[cursor]
      cursor += 1
      return (row: SeedRow) => row[column] === value
    }

    return () => true
  })

  return (row) => predicates.every((predicate) => predicate(row))
}

function sortRows(rows: SeedRow[], orderClause: string): SeedRow[] {
  const criteria = splitTopLevel(orderClause).map((rawCriterion) => {
    const criterion = rawCriterion.trim()
    const coalesceMatch = criterion.match(
      /^COALESCE\((\w+),\s*('(?:[^']*)'|-?\d+(?:\.\d+)?)\)(?:\s+(ASC|DESC))?$/i,
    )
    if (coalesceMatch) {
      const column = coalesceMatch[1]
      const fallback = parseLiteral(coalesceMatch[2])
      const direction = (coalesceMatch[3] ?? 'ASC').toUpperCase()
      return {
        direction,
        value: (row: SeedRow) => row[column] ?? fallback,
      }
    }

    const columnMatch = criterion.match(/^(\w+)(?:\s+(ASC|DESC))?$/i)
    if (columnMatch) {
      const column = columnMatch[1]
      const direction = (columnMatch[2] ?? 'ASC').toUpperCase()
      return {
        direction,
        value: (row: SeedRow) => row[column],
      }
    }

    return {
      direction: 'ASC',
      value: () => undefined,
    }
  })

  return [...rows].sort((left, right) => {
    for (const criterion of criteria) {
      const comparison = compareValues(
        criterion.value(left),
        criterion.value(right),
      )
      if (comparison !== 0) {
        return criterion.direction === 'DESC' ? -comparison : comparison
      }
    }
    return 0
  })
}

function applyCascadeDelete(
  tables: SeedTables,
  tableName: string,
  removedRows: readonly SeedRow[],
): void {
  if (removedRows.length === 0) return

  if (tableName === 'bookings') {
    const bookingIds = new Set(removedRows.map((row) => row['id']))
    tables.booking_item_links = tables.booking_item_links.filter(
      (row) => !bookingIds.has(row['booking_id']),
    )
    tables.booking_attachments = tables.booking_attachments.filter(
      (row) => !bookingIds.has(row['booking_id']),
    )
    return
  }

  if (tableName === 'items') {
    const itemIds = new Set(removedRows.map((row) => row['id']))
    tables.booking_item_links = tables.booking_item_links.filter(
      (row) => !itemIds.has(row['item_id']),
    )
  }
}

function hasDuplicateRow(
  tableName: string,
  rows: readonly SeedRow[],
  row: SeedRow,
): boolean {
  if (tableName === 'booking_item_links') {
    return rows.some(
      (existing) =>
        existing['booking_id'] === row['booking_id'] &&
        existing['item_id'] === row['item_id'],
    )
  }

  if (tableName === 'booking_budget_overrides') {
    return rows.some((existing) => existing['booking_id'] === row['booking_id'])
  }

  if (tableName === 'exchange_rate_cache') {
    return rows.some(
      (existing) =>
        existing['base_currency'] === row['base_currency'] &&
        existing['target_currency'] === row['target_currency'],
    )
  }

  if ('id' in row) {
    return rows.some((existing) => existing['id'] === row['id'])
  }

  return false
}

function removeConflictingRow(
  tableName: string,
  rows: SeedRow[],
  row: SeedRow,
): SeedRow[] {
  if (tableName === 'booking_item_links') {
    return rows.filter(
      (existing) =>
        !(
          existing['booking_id'] === row['booking_id'] &&
          existing['item_id'] === row['item_id']
        ),
    )
  }

  if (tableName === 'booking_budget_overrides') {
    return rows.filter(
      (existing) => existing['booking_id'] !== row['booking_id'],
    )
  }

  if (tableName === 'exchange_rate_cache') {
    return rows.filter(
      (existing) =>
        !(
          existing['base_currency'] === row['base_currency'] &&
          existing['target_currency'] === row['target_currency']
        ),
    )
  }

  if ('id' in row) {
    return rows.filter((existing) => existing['id'] !== row['id'])
  }

  return rows
}

function executeSelect(
  tables: SeedTables,
  sql: string,
  params: readonly unknown[],
): SqliteAdapterRow[] {
  const selectMatch = sql.match(/^SELECT\s+(.+?)\s+FROM\s+/i)
  const tableMatch = sql.match(/FROM\s+(\w+)/i)
  if (!selectMatch || !tableMatch) return []

  const selectedColumns = selectMatch[1].trim()
  const tableName = tableMatch[1].toLowerCase()
  let rows = (tables[tableName] ?? []).map(cloneRow)

  const whereMatch = sql.match(/WHERE\s+(.+?)(?:\s+ORDER\s+BY|\s*$)/i)
  if (whereMatch) {
    rows = rows.filter(buildPredicate(whereMatch[1].trim(), params))
  }

  const orderMatch = sql.match(/ORDER\s+BY\s+(.+)$/i)
  if (orderMatch) {
    rows = sortRows(rows, orderMatch[1].trim())
  }

  if (selectedColumns === '*') {
    return rows
  }

  if (/^\w+$/.test(selectedColumns)) {
    return rows.map((row) => ({ [selectedColumns]: row[selectedColumns] }))
  }

  return rows
}

function executeInsert(
  tables: SeedTables,
  sql: string,
  params: readonly unknown[],
): void {
  const [insert, update] = sql.split(
    / ON CONFLICT\(booking_id\) DO UPDATE SET /i,
  )
  const match = insert.match(
    /^INSERT(?:\s+OR\s+(IGNORE|REPLACE))?\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\([^)]+\)$/i,
  )
  if (!match) return

  const conflictAction = (match[1] ?? '').toUpperCase()
  const tableName = match[2].toLowerCase()
  const columns = match[3].split(',').map((column) => column.trim())
  const row: SeedRow = {}

  columns.forEach((column, index) => {
    row[column] = params[index] ?? null
  })

  if (!tables[tableName]) {
    tables[tableName] = []
  }

  if (update && tableName === 'booking_budget_overrides') {
    const choices = tables.booking_budget_overrides
    const saved = choices.find((choice) => choice.booking_id === row.booking_id)
    if (saved) {
      for (const assignment of update.split(',')) {
        const [column, value] = assignment.trim().split(/\s*=\s*/)
        if (value !== `excluded.${column}`) throw new Error(assignment)
        saved[column] = row[column]
      }
    } else {
      choices.push({ excluded: 0, override_category: null, ...row })
    }
    return
  }

  const isDuplicate = hasDuplicateRow(tableName, tables[tableName], row)

  if (conflictAction === 'IGNORE' && isDuplicate) {
    return
  }

  if (conflictAction === 'REPLACE' && isDuplicate) {
    tables[tableName] = removeConflictingRow(tableName, tables[tableName], row)
  }

  tables[tableName].push(row)
}

function executeUpdate(
  tables: SeedTables,
  sql: string,
  params: readonly unknown[],
): void {
  const tableMatch = sql.match(/^UPDATE\s+(\w+)\s+SET\s+/i)
  const setMatch = sql.match(/\sSET\s+(.+?)\s+WHERE\s+/i)
  const whereMatch = sql.match(/\sWHERE\s+(.+)$/i)
  if (!tableMatch || !setMatch || !whereMatch) return

  const tableName = tableMatch[1].toLowerCase()
  const setColumns = setMatch[1]
    .split(',')
    .map((part) => part.split('=')[0].trim())
  const setValues = params.slice(0, setColumns.length)
  const whereValues = params.slice(setColumns.length)
  const rows = tables[tableName] ?? []
  const predicate = buildPredicate(whereMatch[1].trim(), whereValues)
  const target = rows.find(predicate)

  if (!target) return

  setColumns.forEach((column, index) => {
    target[column] = setValues[index] ?? null
  })
}

function executeDelete(
  tables: SeedTables,
  sql: string,
  params: readonly unknown[],
): void {
  const match = sql.match(/^DELETE\s+FROM\s+(\w+)\s+WHERE\s+(.+)$/i)
  if (!match) return

  const tableName = match[1].toLowerCase()
  const predicate = buildPredicate(match[2].trim(), params)
  const existingRows = tables[tableName] ?? []
  const removedRows = existingRows.filter(predicate)
  tables[tableName] = existingRows.filter((row) => !predicate(row))
  applyCascadeDelete(tables, tableName, removedRows)
}

function executeSql(
  tables: SeedTables,
  sql: string,
  params: readonly unknown[] = [],
): SqliteAdapterRow[] {
  const normalized = normalizeSql(sql)
  if (/^SELECT/i.test(normalized)) {
    return executeSelect(tables, normalized, params)
  }

  if (/^INSERT/i.test(normalized)) {
    executeInsert(tables, normalized, params)
    return []
  }

  if (/^UPDATE/i.test(normalized)) {
    executeUpdate(tables, normalized, params)
    return []
  }

  if (/^DELETE/i.test(normalized)) {
    executeDelete(tables, normalized, params)
    return []
  }

  return []
}

export class InMemorySqliteAdapter implements ISqliteAdapter {
  #tables: SeedTables

  constructor(seed: Partial<SeedData> | SeedTables = {}) {
    this.#tables = buildSeedTables(seed)
  }

  async init(): Promise<void> {
    // No-op: tables are ready immediately.
  }

  execute(sql: string, params: unknown[] = []): Promise<SqliteAdapterRow[]> {
    return Promise.resolve(executeSql(this.#tables, sql, params))
  }

  executeBatch(
    statements: Array<{ sql: string; params?: unknown[] }>,
  ): Promise<void> {
    for (const statement of statements) {
      executeSql(this.#tables, statement.sql, statement.params ?? [])
    }
    return Promise.resolve()
  }

  getDatabase(): number {
    return 0
  }

  snapshot(): SeedTables {
    return cloneTables(this.#tables)
  }
}

export async function installSeededDb(
  page: Pick<Page, 'addInitScript'>,
  seed: Partial<SeedData>,
): Promise<void> {
  const tables = buildSeedTables(seed)

  await page.addInitScript({
    content: `window.${INIT_SCRIPT_CONFIG_KEY} = ${JSON.stringify({
      seedTables: tables,
      storageKey: TABLES_STORAGE_KEY,
    })};`,
  })
  await page.addInitScript({ path: SEEDED_DB_BROWSER_SCRIPT })
}

/**
 * Makes each start look like a reload. Then a trip of the seed that is near the
 * date of the test run does not open the Today screen by itself.
 */
export async function stayOnFirstPage(
  page: Pick<Page, 'addInitScript'>,
): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem('tabiki:last-seen', String(Date.now()))
  })
}

export async function readSeededTables(
  page: Pick<Page, 'evaluate'>,
): Promise<SeedTables> {
  const tables = await page.evaluate((storageKey) => {
    const raw = sessionStorage.getItem(storageKey)
    return raw ? JSON.parse(raw) : {}
  }, TABLES_STORAGE_KEY)

  return buildSeedTables(tables as SeedTables)
}
