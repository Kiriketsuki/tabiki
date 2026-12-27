import { test, expect, type Page } from '@playwright/test'
import { isDeepStrictEqual } from 'node:util'
import type { DatabaseSync } from 'node:sqlite'
import { openStoredDatabase } from './real-database'

export type Row = Record<string, unknown>
export type Tables = Record<string, Record<string, Row>>

// Use all columns of a compound key so that a second link cannot hide a lost one.
// Compare structured fields by value, even when a writer changes the key order.
export function readTables(database: DatabaseSync): Tables {
  const tables: Tables = {}
  const names = database
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
  for (const { name } of names) {
    if (typeof name !== 'string' || !/^\w+$/.test(name))
      throw new Error('Unknown table')
    const columns = database.prepare(`PRAGMA table_info("${name}")`).all()
    const keys = columns
      .filter((c) => c.pk)
      .sort((a, b) => Number(a.pk) - Number(b.pk))
      .map((c) => String(c.name))
    const rows: Row[] = database
      .prepare(`SELECT ${keys.length ? '' : 'rowid,'} * FROM "${name}"`)
      .all()
    if (!keys.length) keys.push('rowid')
    tables[name] = {}
    for (const row of rows) {
      const id = keys.map((k) => encodeURIComponent(String(row[k]))).join('/')
      for (const field of [
        'extra_fields',
        'cities',
        'poi_data',
        'geometry',
        'stops_before',
        'stops_after',
      ]) {
        const value = row[field]
        if (typeof value === 'string') row[field] = JSON.parse(value)
      }
      tables[name][id] = row
    }
  }
  return tables
}

// Read the committed copy on the phone, including tables outside the backup.
export async function snapshot(page: Page): Promise<Tables> {
  const database = await openStoredDatabase(
    page,
    test.info().outputPath('snapshot.db'),
  )
  try {
    return readTables(database)
  } finally {
    database.close()
  }
}

const union = (a: Row, b: Row) =>
  new Set([...Object.keys(a), ...Object.keys(b)])

export function differences(expected: Tables, actual: Tables) {
  const result = []
  for (const table of union(expected, actual)) {
    const left = expected[table] ?? {}
    const right = actual[table] ?? {}
    for (const id of union(left, right)) {
      const before = left[id]
      const after = right[id]
      if (!before || !after) {
        result.push({ table, id, before, after })
        continue
      }
      for (const field of union(before, after)) {
        if (
          field !== 'updated_at' &&
          !isDeepStrictEqual(before[field], after[field])
        )
          result.push({
            table,
            id,
            field,
            before: before[field],
            after: after[field],
          })
      }
    }
  }
  return result
}

// Wait for the screen to finish the action in act(). Describe only the
// requested change. Playwright lists any other changes with both values.
export async function checkChange(
  page: Page,
  act: () => Promise<unknown>,
  change: (expected: Tables, actual: Tables) => void = () => {},
) {
  const expected = await snapshot(page)
  await act()
  const actual = await snapshot(page)
  change(expected, actual)
  const diff = differences(expected, actual)
  if (diff.length) console.log('Unexpected changes', JSON.stringify(diff))
  expect.soft(diff).toEqual([])
  return actual
}
