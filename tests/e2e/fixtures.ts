import { test as base, type Page } from '@playwright/test'
export { expect } from '@playwright/test'

// ---------------------------------------------------------------------------
// Seed data types (plain row shapes matching the DB schema)
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>

interface SeedData {
  trips: Row[]
  days: Row[]
  items: Row[]
}

// ---------------------------------------------------------------------------
// Test seed: japan-2026 trip with five seeded days for cards, list mode, and CRUD flows
// ---------------------------------------------------------------------------

const SEED: SeedData = {
  trips: [
    {
      id: 'japan-2026',
      format_version: '1.0',
      name: 'Japan 2026',
      start_date: '2026-04-01',
      end_date: '2026-04-14',
      home_currency: 'USD',
      status: 'planning',
      body: '',
      extra_fields: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  ],
  days: [
    {
      id: 'day-1',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-01',
      day_number: 1,
      title: 'Arrival',
      cities: '["Tokyo"]',
      body: '',
      extra_fields: null,
    },
    {
      id: 'day-2',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-02',
      day_number: 2,
      title: 'Tokyo Highlights',
      cities: '["Tokyo"]',
      body: '',
      extra_fields: null,
    },
    {
      id: 'day-3',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-03',
      day_number: 3,
      title: 'Kyoto Temples',
      cities: '["Kyoto"]',
      body: '',
      extra_fields: null,
    },
    {
      id: 'day-4',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-04',
      day_number: 4,
      title: 'Kyoto West',
      cities: '["Kyoto"]',
      body: '',
      extra_fields: null,
    },
    {
      id: 'day-5',
      trip_id: 'japan-2026',
      format_version: '1.0',
      date: '2026-04-05',
      day_number: 5,
      title: 'Departure',
      cities: '["Osaka"]',
      body: '',
      extra_fields: null,
    },
  ],
  items: [
    {
      id: 'item-1',
      day_id: 'day-1',
      type: 'meal',
      name: 'Lunch at Ichiran',
      time_start: '11:30',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 0,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: 1200,
      cost_currency: 'JPY',
      extra_fields: null,
    },
    {
      id: 'item-2',
      day_id: 'day-1',
      type: 'activity',
      name: 'Senso-ji Temple',
      time_start: '14:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 1,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-3',
      day_id: 'day-2',
      type: 'activity',
      name: 'Tokyo Station',
      time_start: '09:30',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 0,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-4',
      day_id: 'day-2',
      type: 'meal',
      name: 'Lunch at Tsuta',
      time_start: '12:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 1,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-5',
      day_id: 'day-2',
      type: 'activity',
      name: 'Shibuya Crossing',
      time_start: '18:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 2,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-6',
      day_id: 'day-3',
      type: 'activity',
      name: 'Fushimi Inari',
      time_start: '08:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 0,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-7',
      day_id: 'day-3',
      type: 'meal',
      name: 'Lunch at Nishiki',
      time_start: '12:30',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 1,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-8',
      day_id: 'day-3',
      type: 'activity',
      name: 'Gion Evening Walk',
      time_start: '19:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 2,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-9',
      day_id: 'day-4',
      type: 'activity',
      name: 'Arashiyama Bamboo',
      time_start: '09:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 0,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-10',
      day_id: 'day-4',
      type: 'activity',
      name: 'Kinkaku-ji',
      time_start: '13:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 1,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-11',
      day_id: 'day-5',
      type: 'transport',
      name: 'Departure',
      time_start: '10:00',
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 0,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
    {
      id: 'item-12',
      day_id: 'day-5',
      type: 'rest',
      name: 'Airport Lounge',
      time_start: null,
      time_end: null,
      duration: null,
      category: null,
      booked: 0,
      sort_order: 1,
      location_name: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      location_place_id: null,
      cost_amount: null,
      cost_currency: null,
      extra_fields: null,
    },
  ],
}

// ---------------------------------------------------------------------------
// Custom fixtures
// ---------------------------------------------------------------------------

interface Fixtures {
  /** Page with mock in-memory DB pre-seeded with the japan-2026 trip. */
  seededPage: Page
}

export const test = base.extend<Fixtures>({
  seededPage: async ({ page }, use) => {
    // Inject the in-memory adapter before any page scripts run.
    // The function body is compiled to JS by Playwright's esbuild transform,
    // so TypeScript syntax inside is safe to use.
    await page.addInitScript((seed: SeedData) => {
      const TABLES_STORAGE_KEY = '__trkip_e2e_tables__'

      // ── In-memory SQL adapter ─────────────────────────────────────────────
      // Handles the exact SQL patterns emitted by BaseRepository, TripRepository,
      // and ItemRepository. All tables are stored as arrays of plain row objects.

      const storedTables = sessionStorage.getItem(TABLES_STORAGE_KEY)
      const tables: Record<string, Row[]> = storedTables
        ? JSON.parse(storedTables) as Record<string, Row[]>
        : {
          trips: seed.trips.map((r) => Object.assign({}, r)),
          days: seed.days.map((r) => Object.assign({}, r)),
          items: seed.items.map((r) => Object.assign({}, r)),
          destinations: [],
          trip_tags: [],
        }

      function persistTables(): void {
        sessionStorage.setItem(TABLES_STORAGE_KEY, JSON.stringify(tables))
      }

      persistTables()

      // ── SELECT ──────────────────────────────────────────────────────────

      function executeSelect(sql: string, params: unknown[]): Row[] {
        const tableMatch = sql.match(/FROM\s+(\w+)/i)
        if (!tableMatch) return []
        const tableName = tableMatch[1].toLowerCase()
        let rows: Row[] = (tables[tableName] ?? []).map((r) => Object.assign({}, r))

        // WHERE clause (captures everything up to ORDER BY or end of string)
        const whereMatch = sql.match(/WHERE\s+(.+?)(?:\s+ORDER\s+BY|\s*$)/i)
        if (whereMatch) {
          const cond = whereMatch[1].trim()

          // WHERE col IN (?, ?, ...)
          const inMatch = cond.match(/^(\w+)\s+IN\s*\(([\s?,]+)\)/i)
          if (inMatch) {
            const col = inMatch[1]
            const qCount = (inMatch[2].match(/\?/g) ?? []).length
            const vals = params.slice(0, qCount)
            rows = rows.filter((r) => vals.includes(r[col]))
          } else {
            // WHERE col = ?
            const eqMatch = cond.match(/^(\w+)\s*=\s*\?/i)
            if (eqMatch) {
              const col = eqMatch[1]
              rows = rows.filter((r) => r[col] === params[0])
            }
          }
        }

        // ORDER BY col
        const orderMatch = sql.match(/ORDER\s+BY\s+(\w+)/i)
        if (orderMatch) {
          const col = orderMatch[1]
          rows = rows.slice().sort((a, b) => {
            const av = a[col]
            const bv = b[col]
            if (av == null && bv == null) return 0
            if (av == null) return -1
            if (bv == null) return 1
            return av < bv ? -1 : av > bv ? 1 : 0
          })
        }

        // SELECT single_col FROM ... → project to {col: value}
        const colMatch = sql.match(/^SELECT\s+(\w+)\s+FROM/i)
        if (colMatch && colMatch[1] !== '*') {
          const col = colMatch[1]
          return rows.map((r) => ({ [col]: r[col] }))
        }

        return rows
      }

      // ── INSERT ──────────────────────────────────────────────────────────

      function executeInsert(sql: string, params: unknown[]): void {
        const m = sql.match(/INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\([^)]+\)/i)
        if (!m) return
        const tableName = m[1].toLowerCase()
        if (!tables[tableName]) tables[tableName] = []
        const cols = m[2].split(',').map((c: string) => c.trim())
        const row: Row = {}
        cols.forEach((col: string, i: number) => {
          row[col] = params[i] !== undefined ? params[i] : null
        })
        tables[tableName].push(row)
        persistTables()
      }

      // ── UPDATE ──────────────────────────────────────────────────────────

      function executeUpdate(sql: string, params: unknown[]): void {
        const tableMatch = sql.match(/UPDATE\s+(\w+)\s+SET/i)
        if (!tableMatch) return
        const tableName = tableMatch[1].toLowerCase()
        const setMatch = sql.match(/SET\s+(.+?)\s+WHERE/i)
        if (!setMatch) return
        const setCols = setMatch[1].split(',').map((p: string) => p.split('=')[0].trim())
        const id = params[setCols.length]
        const arr = tables[tableName]
        if (!arr) return
        const idx = arr.findIndex((r) => r['id'] === id)
        if (idx === -1) return
        const updated = Object.assign({}, arr[idx])
        setCols.forEach((col: string, i: number) => {
          updated[col] = params[i]
        })
        arr[idx] = updated
        persistTables()
      }

      // ── DELETE ──────────────────────────────────────────────────────────

      function executeDelete(sql: string, params: unknown[]): void {
        const m = sql.match(/DELETE\s+FROM\s+(\w+)\s+WHERE\s+id\s*=\s*\?/i)
        if (!m) return
        const tableName = m[1].toLowerCase()
        if (!tables[tableName]) return
        tables[tableName] = tables[tableName].filter((r) => r['id'] !== params[0])
        persistTables()
      }

      // ── Dispatcher ──────────────────────────────────────────────────────

      function execute(sql: string, params: unknown[]): Row[] {
        const s = sql.trim().replace(/\s+/g, ' ')
        if (/^SELECT/i.test(s)) return executeSelect(s, params)
        if (/^INSERT/i.test(s)) {
          executeInsert(s, params)
          return []
        }
        if (/^UPDATE/i.test(s)) {
          executeUpdate(s, params)
          return []
        }
        if (/^DELETE/i.test(s)) {
          executeDelete(s, params)
          return []
        }
        // BEGIN / COMMIT / ROLLBACK — no-op for in-memory store
        return []
      }

      // Expose the adapter on window so main.ts can provide it to Vue
      ;(window as unknown as Record<string, unknown>)['__e2e_db__'] = {
        init: () => Promise.resolve(),
        execute: (sql: string, params?: unknown[]) =>
          Promise.resolve(execute(sql, params ?? [])),
        executeBatch: (statements: Array<{ sql: string; params?: unknown[] }>) => {
          for (const stmt of statements) {
            execute(stmt.sql, stmt.params ?? [])
          }
          return Promise.resolve()
        },
        getDatabase: () => 0,
      }
    }, SEED)

    await use(page)
  },
})
