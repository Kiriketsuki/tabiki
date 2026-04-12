import { describe, it, expect, vi, beforeEach } from 'vitest'

let nanoidCounter = 0
vi.mock('@/lib/trkip-format/ids/generate-id', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/trkip-format/ids/generate-id')
  >('@/lib/trkip-format/ids/generate-id')
  return {
    ...actual,
    generateNanoid: () => `nano${String(++nanoidCounter).padStart(3, '0')}`,
  }
})

// Import after mock registration so the mock is active
import { ImportService } from '@/domains/trip-data/services/import-service'
import { adaptPaste } from '@/domains/trip-data/adapters/paste-adapter'
import { adaptFiles } from '@/domains/trip-data/adapters/file-adapter'
import { adaptFolder } from '@/domains/trip-data/adapters/folder-adapter'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'

// ---------------------------------------------------------------------------
// Inline .trkip content helpers
// ---------------------------------------------------------------------------

function makeTripContent(overrides: Record<string, string> = {}): string {
  const fields: Record<string, string> = {
    type: 'trip',
    format_version: '"1.0"',
    name: 'Japan 2026',
    slug: 'japan-2026',
    start_date: '2026-04-01',
    end_date: '2026-04-05',
    home_currency: 'JPY',
    ...overrides,
  }
  const yaml = Object.entries(fields)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n')
  return `---\n${yaml}\ndestinations:\n  - name: Tokyo\n    lat: 35.6762\n    lng: 139.6503\n---\n`
}

function makeDayContent(
  date: string,
  dayNumber: number,
  items: string[] = [],
): string {
  const itemsYaml =
    items.length > 0
      ? `items:\n${items.map((name) => `  - id: ${name.toLowerCase().replace(/\s+/g, '-')}\n    type: activity\n    name: ${name}`).join('\n')}`
      : 'items: []'
  return `---\ntype: day\nformat_version: "1.0"\ntrip: japan-2026\ndate: ${date}\nday_number: ${dayNumber}\n${itemsYaml}\n---\n`
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Import integration — full pipeline round-trips', () => {
  const existsBySlug = vi.fn().mockResolvedValue(false)

  beforeEach(() => {
    vi.clearAllMocks()
  })

  // -------------------------------------------------------------------------
  // 1. Full paste import round-trip
  // -------------------------------------------------------------------------

  it('full paste import round-trip — adaptPaste → ImportService → success with trip and destination INSERTs', async () => {
    const content = makeTripContent()
    const map = adaptPaste(content)

    const db = makeMockAdapter()
    const findExisting = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExisting, existsBySlug)

    const result = await service.importTrip(map)

    expect(result.status).toBe('success')
    expect(db.executeBatch).toHaveBeenCalledOnce()

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // Must include a trip INSERT
    expect(statements.some((s) => s.sql.startsWith('INSERT INTO trips'))).toBe(
      true,
    )

    // Must include at least one destination INSERT (Tokyo)
    expect(
      statements.some((s) => s.sql.startsWith('INSERT INTO destinations')),
    ).toBe(true)
  })

  // -------------------------------------------------------------------------
  // 2. Full file import with day files
  // -------------------------------------------------------------------------

  it('full file import with two day files — trip + destinations + 2 days + items all inserted', async () => {
    const files = [
      { name: 'trip.trkip', content: makeTripContent() },
      {
        name: 'day-1.trkip',
        content: makeDayContent('2026-04-01', 1, [
          'Shinjuku Walk',
          'Ramen Dinner',
        ]),
      },
      {
        name: 'day-2.trkip',
        content: makeDayContent('2026-04-02', 2, ['Asakusa Visit']),
      },
    ]

    const map = adaptFiles(files)

    const db = makeMockAdapter()
    const findExisting = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExisting, existsBySlug)

    const result = await service.importTrip(map)

    expect(result.status).toBe('success')
    expect(db.executeBatch).toHaveBeenCalledOnce()

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // 1 trip INSERT
    const tripInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO trips'),
    )
    expect(tripInserts).toHaveLength(1)

    // 1 destination INSERT (Tokyo)
    expect(
      statements.some((s) => s.sql.startsWith('INSERT INTO destinations')),
    ).toBe(true)

    // 2 day INSERTs
    const dayInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO days'),
    )
    expect(dayInserts).toHaveLength(2)

    // 3 item INSERTs total (2 in day-1, 1 in day-2)
    const itemInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO items'),
    )
    expect(itemInserts).toHaveLength(3)
  })

  // -------------------------------------------------------------------------
  // 3. Import with .trkip.md extension
  // -------------------------------------------------------------------------

  it('import with .trkip.md extension — adapter strips .md suffix, import succeeds', async () => {
    const files = [
      { name: 'trip.trkip.md', content: makeTripContent() },
      {
        name: 'day-1.trkip.md',
        content: makeDayContent('2026-04-01', 1, ['Temple Visit']),
      },
    ]

    const map = adaptFiles(files)

    const db = makeMockAdapter()
    const findExisting = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExisting, existsBySlug)

    const result = await service.importTrip(map)

    // The adapter must have normalised the key so parseFolder recognises it
    expect(result.status).toBe('success')
    if (result.status === 'success') {
      expect(result.trip.slug).toBe('japan-2026')
    }
    expect(db.executeBatch).toHaveBeenCalledOnce()
  })

  // -------------------------------------------------------------------------
  // 4. Import with tags extraction
  // -------------------------------------------------------------------------

  it('import with tags field — tag INSERT statements are generated for each tag', async () => {
    // tags is not a known Trip scalar; the type-mapper's extractTags reads extra fields
    const content = makeTripContent({ tags: '[japan, food, adventure]' })
    const map = adaptPaste(content)

    const db = makeMockAdapter()
    const findExisting = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExisting, existsBySlug)

    const result = await service.importTrip(map)

    // Tags do not make the import fail — success is expected
    expect(result.status).toBe('success')
    expect(db.executeBatch).toHaveBeenCalledOnce()

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    const tagInserts = statements.filter(
      (s) => s.sql === 'INSERT INTO trip_tags (trip_id, tag) VALUES (?, ?)',
    )
    expect(tagInserts.length).toBeGreaterThanOrEqual(3)

    const insertedTags = tagInserts.map((s) => s.params[1])
    expect(insertedTags).toContain('japan')
    expect(insertedTags).toContain('food')
    expect(insertedTags).toContain('adventure')
  })

  // -------------------------------------------------------------------------
  // 5. Folder import filters non-trkip files
  // -------------------------------------------------------------------------

  it('folder import with mixed file types — only .trkip files contribute to import statements', async () => {
    // adaptFolder takes a ReadonlyMap; non-trkip files pass through but parseFolder ignores them
    const rawFiles = new Map([
      ['trip.trkip', makeTripContent()],
      ['day-1.trkip', makeDayContent('2026-04-01', 1, ['Garden Walk'])],
      ['notes.txt', 'just some text notes'],
      ['photo.jpg', 'binary image data (not real)'],
    ])

    const map = adaptFolder(rawFiles)

    const db = makeMockAdapter()
    const findExisting = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExisting, existsBySlug)

    const result = await service.importTrip(map)

    // Non-.trkip files must not cause a parse error or contribute rows
    expect(result.status).toBe('success')
    expect(db.executeBatch).toHaveBeenCalledOnce()

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // Only one trip row
    const tripInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO trips'),
    )
    expect(tripInserts).toHaveLength(1)

    // Only one day row (from day-1.trkip)
    const dayInserts = statements.filter((s) =>
      s.sql.startsWith('INSERT INTO days'),
    )
    expect(dayInserts).toHaveLength(1)
  })

  // -------------------------------------------------------------------------
  // 6. Atomic rollback simulation
  // -------------------------------------------------------------------------

  it('atomic rollback — executeBatch throws, error propagates and no partial state', async () => {
    const content = makeTripContent()
    const map = adaptPaste(content)

    const db = makeMockAdapter({
      executeBatch: vi.fn().mockRejectedValue(new Error('SQLITE_CONSTRAINT')),
    })
    const findExisting = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExisting, existsBySlug)

    await expect(service.importTrip(map)).rejects.toThrow('SQLITE_CONSTRAINT')

    // executeBatch was attempted exactly once (no retry logic should re-insert)
    expect(db.executeBatch).toHaveBeenCalledOnce()
  })

  // -------------------------------------------------------------------------
  // 7. Replace trip end-to-end
  // -------------------------------------------------------------------------

  it('replace trip — statements begin with DELETEs before INSERTs', async () => {
    // First import to establish baseline understanding of the folder shape
    const files = [
      {
        name: 'trip.trkip',
        content: makeTripContent({ name: 'Japan 2026 v2' }),
      },
      {
        name: 'day-1.trkip',
        content: makeDayContent('2026-04-01', 1, ['New Activity']),
      },
    ]
    const map = adaptFiles(files)

    // Parse via ImportService internals by calling replaceTrip directly with the folder
    // We need to get a TripFolder — use parseFolder from trkip-format
    const { parseFolder } = await import('@/lib/trkip-format')
    const parseResult = parseFolder(map)
    expect(parseResult.data).not.toBeNull()
    const folder = parseResult.data!

    const db = makeMockAdapter()
    const findExisting = vi.fn().mockResolvedValue(null)
    const service = new ImportService(db, findExisting, existsBySlug)

    const result = await service.replaceTrip('japan-2026', folder)

    expect(result.slug).toBe('japan-2026')
    expect(db.executeBatch).toHaveBeenCalledOnce()

    const [statements] = (db.executeBatch as ReturnType<typeof vi.fn>).mock
      .calls[0] as [Array<{ sql: string; params: unknown[] }>]

    // First 9 statements must be DELETEs (bookings add three more replace deletes)
    const firstNine = statements.slice(0, 10)
    expect(firstNine.every((s) => s.sql.startsWith('DELETE'))).toBe(true)

    // Remaining must be INSERTs
    const inserts = statements.slice(10)
    expect(inserts.length).toBeGreaterThan(0)
    expect(inserts.every((s) => s.sql.startsWith('INSERT'))).toBe(true)
  })
})
