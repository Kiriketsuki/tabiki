import { describe, it, expect } from 'vitest'
import {
  validateTrip,
  validateDay,
  validateFolder,
} from '@/lib/trkip-format/validator/validate'
import type { Trip } from '@/lib/trkip-format/types/trip'
import type { Day, Item } from '@/lib/trkip-format/types/day'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeTrip(overrides?: Partial<Trip>): Trip {
  return {
    type: 'trip',
    format_version: '1.0',
    name: 'Tokyo 2026',
    slug: 'tokyo-2026',
    start_date: '2026-07-15',
    end_date: '2026-07-20',
    home_currency: 'USD',
    destinations: [{ name: 'Tokyo', lat: 35.6762, lng: 139.6503 }],
    body: '',
    ...overrides,
  }
}

function makeItem(overrides?: Partial<Item>): Item {
  return {
    id: 'shrine-a7k2',
    type: 'activity',
    name: 'Visit Meiji Shrine',
    ...overrides,
  }
}

function makeDay(overrides?: Partial<Day>): Day {
  return {
    type: 'day',
    format_version: '1.0',
    trip: 'tokyo-2026',
    date: '2026-07-15',
    day_number: 1,
    items: [makeItem()],
    body: '',
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Trip-level rules
// ---------------------------------------------------------------------------

describe('validateTrip', () => {
  it('clean trip produces no issues', () => {
    const result = validateTrip(makeTrip())
    expect(result.errors).toHaveLength(0)
    expect(result.warnings).toHaveLength(0)
  })

  it('MISSING_TYPE — trip with empty type', () => {
    const result = validateTrip(makeTrip({ type: '' as 'trip' }))
    expect(result.errors.some((e) => e.code === 'MISSING_TYPE')).toBe(true)
  })

  it('INVALID_TYPE — trip with wrong type', () => {
    const result = validateTrip(makeTrip({ type: 'day' as 'trip' }))
    expect(result.errors.some((e) => e.code === 'INVALID_TYPE')).toBe(true)
  })

  it('MISSING_VERSION — trip with empty format_version', () => {
    const result = validateTrip(makeTrip({ format_version: '' }))
    expect(result.errors.some((e) => e.code === 'MISSING_VERSION')).toBe(true)
  })

  it('UNKNOWN_VERSION warning — trip with unknown format_version', () => {
    const result = validateTrip(makeTrip({ format_version: '99.0' }))
    expect(result.warnings.some((w) => w.code === 'UNKNOWN_VERSION')).toBe(true)
  })

  it('INVALID_DATE — trip with bad start_date', () => {
    const result = validateTrip(makeTrip({ start_date: 'not-a-date' }))
    expect(
      result.errors.some(
        (e) => e.code === 'INVALID_DATE' && e.field === 'start_date',
      ),
    ).toBe(true)
  })

  it('INVALID_DATE — trip with bad end_date', () => {
    const result = validateTrip(makeTrip({ end_date: '2026-13-01' }))
    expect(
      result.errors.some(
        (e) => e.code === 'INVALID_DATE' && e.field === 'end_date',
      ),
    ).toBe(true)
  })

  it('MISSING_DATE — trip with missing start_date', () => {
    const result = validateTrip(makeTrip({ start_date: '' }))
    expect(result.errors.some((e) => e.code === 'MISSING_DATE')).toBe(true)
  })

  it('TAGS_PRESENT — trip with tags array', () => {
    const trip = { ...makeTrip(), tags: ['beach', 'culture'] } as Trip
    const result = validateTrip(trip)
    expect(result.warnings.some((w) => w.code === 'TAGS_PRESENT')).toBe(true)
  })

  it('TAGS_PRESENT — no warning when tags absent', () => {
    const result = validateTrip(makeTrip())
    expect(result.warnings.some((w) => w.code === 'TAGS_PRESENT')).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Day-level rules (includes item rules)
// ---------------------------------------------------------------------------

describe('validateDay', () => {
  it('clean day produces no errors', () => {
    const result = validateDay(makeDay())
    expect(result.errors).toHaveLength(0)
  })

  it('MISSING_TYPE — day with empty type', () => {
    const result = validateDay(makeDay({ type: '' as 'day' }))
    expect(result.errors.some((e) => e.code === 'MISSING_TYPE')).toBe(true)
  })

  it('INVALID_TYPE — day with wrong type', () => {
    const result = validateDay(makeDay({ type: 'trip' as 'day' }))
    expect(result.errors.some((e) => e.code === 'INVALID_TYPE')).toBe(true)
  })

  it('MISSING_VERSION — day with empty format_version', () => {
    const result = validateDay(makeDay({ format_version: '' }))
    expect(result.errors.some((e) => e.code === 'MISSING_VERSION')).toBe(true)
  })

  it('MISSING_DATE — day with empty date', () => {
    const result = validateDay(makeDay({ date: '' }))
    expect(result.errors.some((e) => e.code === 'MISSING_DATE')).toBe(true)
  })

  it('INVALID_DATE — day with bad date', () => {
    const result = validateDay(makeDay({ date: 'not-a-date' }))
    expect(result.errors.some((e) => e.code === 'INVALID_DATE')).toBe(true)
  })

  it('DUPLICATE_ID — day with two items sharing same id', () => {
    const result = validateDay(
      makeDay({
        items: [
          makeItem({ id: 'shrine-a7k2' }),
          makeItem({ id: 'shrine-a7k2', name: 'Another shrine' }),
        ],
      }),
    )
    expect(
      result.warnings.some(
        (e) => e.code === 'DUPLICATE_ID' && e.field === 'items[1].id',
      ),
    ).toBe(true)
  })

  it('MISSING_NAME — item without name', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ name: '' })],
      }),
    )
    expect(result.errors.some((e) => e.code === 'MISSING_NAME')).toBe(true)
  })

  it('MISSING_ITEM_TYPE — item without type', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ type: '' as 'activity' })],
      }),
    )
    expect(result.errors.some((e) => e.code === 'MISSING_ITEM_TYPE')).toBe(true)
  })

  it('INVALID_ITEM_TYPE — item with unknown type', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ type: 'invalid_type' as 'activity' })],
      }),
    )
    expect(
      result.errors.some(
        (e) => e.code === 'INVALID_ITEM_TYPE' && e.value === 'invalid_type',
      ),
    ).toBe(true)
  })

  it('MISSING_COORDS — item with location missing lat/lng', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ location: { name: 'Shrine' } })],
      }),
    )
    expect(result.warnings.some((w) => w.code === 'MISSING_COORDS')).toBe(true)
  })

  it('ZERO_COORDS — item with location at (0, 0)', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ location: { name: 'Nowhere', lat: 0, lng: 0 } })],
      }),
    )
    expect(result.warnings.some((w) => w.code === 'ZERO_COORDS')).toBe(true)
  })

  it('MISSING_COST — item without cost', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem()],
      }),
    )
    expect(result.warnings.some((w) => w.code === 'MISSING_COST')).toBe(true)
  })

  it('UNKNOWN_CATEGORY — item with non-standard category', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ category: 'zorbing' })],
      }),
    )
    expect(
      result.warnings.some(
        (w) => w.code === 'UNKNOWN_CATEGORY' && w.value === 'zorbing',
      ),
    ).toBe(true)
  })

  it('TIME_DURATION — item with bad time_start', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ time_start: 'noon' })],
      }),
    )
    expect(result.warnings.some((w) => w.code === 'TIME_DURATION')).toBe(true)
  })

  it('TIME_DURATION — item with bad time_end', () => {
    const result = validateDay(
      makeDay({
        items: [makeItem({ time_end: '25:00' })],
      }),
    )
    expect(result.warnings.some((w) => w.code === 'TIME_DURATION')).toBe(true)
  })

  it('no MISSING_COORDS when coords present', () => {
    const result = validateDay(
      makeDay({
        items: [
          makeItem({ location: { name: 'Shrine', lat: 35.6, lng: 139.7 } }),
        ],
      }),
    )
    expect(result.warnings.some((w) => w.code === 'MISSING_COORDS')).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Folder-level rules
// ---------------------------------------------------------------------------

describe('validateFolder', () => {
  it('clean folder produces no issues', () => {
    const trip = makeTrip({
      start_date: '2026-07-15',
      end_date: '2026-07-17',
    })
    const days = [
      makeDay({ date: '2026-07-15', day_number: 1 }),
      makeDay({
        date: '2026-07-16',
        day_number: 2,
        items: [makeItem({ id: 'item-2' })],
      }),
      makeDay({
        date: '2026-07-17',
        day_number: 3,
        items: [makeItem({ id: 'item-3' })],
      }),
    ]
    const result = validateFolder(trip, days)
    expect(result.errors).toHaveLength(0)
    // May have MISSING_COST warnings from items, filter to folder-level codes only
    const folderWarnings = result.warnings.filter((w) =>
      [
        'DATE_GAP',
        'DAY_COUNT',
        'MISSING_TRIP',
        'ORPHAN_DAY',
        'DAY_NUM_MISMATCH',
      ].includes(w.code),
    )
    expect(folderWarnings).toHaveLength(0)
  })

  it('MISSING_TRIP — null trip', () => {
    const result = validateFolder(null, [makeDay()])
    expect(result.warnings.some((w) => w.code === 'MISSING_TRIP')).toBe(true)
  })

  it('ORPHAN_DAY — day references wrong trip slug', () => {
    const trip = makeTrip({ slug: 'tokyo-2026' })
    const days = [makeDay({ trip: 'kyoto-2026' })]
    const result = validateFolder(trip, days)
    expect(result.warnings.some((w) => w.code === 'ORPHAN_DAY')).toBe(true)
  })

  it('DAY_NUM_MISMATCH — day_number does not match position from trip start', () => {
    const trip = makeTrip({ start_date: '2026-07-15', end_date: '2026-07-16' })
    const days = [
      makeDay({
        date: '2026-07-16',
        day_number: 1,
        items: [makeItem({ id: 'item-2' })],
      }),
    ]
    const result = validateFolder(trip, days)
    expect(result.warnings.some((w) => w.code === 'DAY_NUM_MISMATCH')).toBe(
      true,
    )
  })

  it('DAY_COUNT — trip spans 3 days but only 2 day files', () => {
    const trip = makeTrip({
      start_date: '2026-07-15',
      end_date: '2026-07-17',
    })
    const days = [
      makeDay({ date: '2026-07-15', day_number: 1 }),
      makeDay({
        date: '2026-07-16',
        day_number: 2,
        items: [makeItem({ id: 'item-2' })],
      }),
    ]
    const result = validateFolder(trip, days)
    expect(result.warnings.some((w) => w.code === 'DAY_COUNT')).toBe(true)
  })

  it('DATE_GAP — days 1, 2, 4 with gap at day 3', () => {
    const trip = makeTrip({
      start_date: '2026-07-15',
      end_date: '2026-07-18',
    })
    const days = [
      makeDay({ date: '2026-07-15', day_number: 1 }),
      makeDay({
        date: '2026-07-16',
        day_number: 2,
        items: [makeItem({ id: 'item-2' })],
      }),
      makeDay({
        date: '2026-07-18',
        day_number: 4,
        items: [makeItem({ id: 'item-3' })],
      }),
    ]
    const result = validateFolder(trip, days)
    expect(result.warnings.some((w) => w.code === 'DATE_GAP')).toBe(true)
  })

  it('folder gating — skips folder rules when file-level errors exist', () => {
    const trip = makeTrip()
    const badDay = makeDay({ date: '', day_number: 1 }) // MISSING_DATE error
    const result = validateFolder(trip, [badDay])
    expect(result.errors.length).toBeGreaterThan(0)
    // No folder-level codes should appear
    const folderCodes = [
      'DATE_GAP',
      'DAY_COUNT',
      'MISSING_TRIP',
      'ORPHAN_DAY',
      'DAY_NUM_MISMATCH',
    ]
    const folderWarnings = result.warnings.filter((w) =>
      folderCodes.includes(w.code),
    )
    expect(folderWarnings).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Scenario Outline: every rule code tested
// ---------------------------------------------------------------------------

describe('all 22 rule codes have at least one test', () => {
  const ruleTests: Array<{ code: string; severity: 'error' | 'warning' }> = [
    { code: 'MISSING_TYPE', severity: 'error' },
    { code: 'INVALID_TYPE', severity: 'error' },
    { code: 'MISSING_VERSION', severity: 'error' },
    { code: 'UNKNOWN_VERSION', severity: 'warning' },
    { code: 'MISSING_DATE', severity: 'error' },
    { code: 'INVALID_DATE', severity: 'error' },
    { code: 'DUPLICATE_ID', severity: 'warning' },
    { code: 'MISSING_NAME', severity: 'error' },
    { code: 'MISSING_ITEM_TYPE', severity: 'error' },
    { code: 'INVALID_ITEM_TYPE', severity: 'error' },
    { code: 'MISSING_COORDS', severity: 'warning' },
    { code: 'ZERO_COORDS', severity: 'warning' },
    { code: 'MISSING_COST', severity: 'warning' },
    { code: 'UNKNOWN_CATEGORY', severity: 'warning' },
    { code: 'DATE_GAP', severity: 'warning' },
    { code: 'DAY_COUNT', severity: 'warning' },
    { code: 'MISSING_TRIP', severity: 'warning' },
    { code: 'ORPHAN_DAY', severity: 'warning' },
    { code: 'TAGS_PRESENT', severity: 'warning' },
    { code: 'DAY_NUM_MISMATCH', severity: 'warning' },
    { code: 'TIME_DURATION', severity: 'warning' },
  ]

  it.each(ruleTests)(
    'rule $code produces severity $severity',
    ({ code, severity }) => {
      const result = triggerRule(code)
      const allIssues = [...result.errors, ...result.warnings]
      const match = allIssues.find((i) => i.code === code)
      expect(match).toBeDefined()
      expect(match!.severity).toBe(severity)
    },
  )
})

function triggerRule(code: string) {
  switch (code) {
    case 'MISSING_TYPE':
      return validateTrip(makeTrip({ type: '' as 'trip' }))
    case 'INVALID_TYPE':
      return validateTrip(makeTrip({ type: 'day' as 'trip' }))
    case 'MISSING_VERSION':
      return validateTrip(makeTrip({ format_version: '' }))
    case 'UNKNOWN_VERSION':
      return validateTrip(makeTrip({ format_version: '99.0' }))
    case 'MISSING_DATE':
      return validateDay(makeDay({ date: '' }))
    case 'INVALID_DATE':
      return validateTrip(makeTrip({ start_date: 'not-a-date' }))
    case 'DUPLICATE_ID':
      return validateDay(
        makeDay({
          items: [makeItem({ id: 'dup-id' }), makeItem({ id: 'dup-id' })],
        }),
      )
    case 'MISSING_NAME':
      return validateDay(makeDay({ items: [makeItem({ name: '' })] }))
    case 'MISSING_ITEM_TYPE':
      return validateDay(
        makeDay({ items: [makeItem({ type: '' as 'activity' })] }),
      )
    case 'INVALID_ITEM_TYPE':
      return validateDay(
        makeDay({ items: [makeItem({ type: 'bad' as 'activity' })] }),
      )
    case 'MISSING_COORDS':
      return validateDay(
        makeDay({ items: [makeItem({ location: { name: 'X' } })] }),
      )
    case 'ZERO_COORDS':
      return validateDay(
        makeDay({
          items: [makeItem({ location: { name: 'X', lat: 0, lng: 0 } })],
        }),
      )
    case 'MISSING_COST':
      return validateDay(makeDay({ items: [makeItem()] }))
    case 'UNKNOWN_CATEGORY':
      return validateDay(
        makeDay({ items: [makeItem({ category: 'zorbing' })] }),
      )
    case 'DATE_GAP': {
      const trip = makeTrip({
        start_date: '2026-07-15',
        end_date: '2026-07-18',
      })
      const days = [
        makeDay({ date: '2026-07-15', day_number: 1 }),
        makeDay({
          date: '2026-07-18',
          day_number: 4,
          items: [makeItem({ id: 'i2' })],
        }),
      ]
      return validateFolder(trip, days)
    }
    case 'DAY_COUNT': {
      const trip = makeTrip({
        start_date: '2026-07-15',
        end_date: '2026-07-17',
      })
      const days = [makeDay({ date: '2026-07-15', day_number: 1 })]
      return validateFolder(trip, days)
    }
    case 'MISSING_TRIP':
      return validateFolder(null, [makeDay()])
    case 'ORPHAN_DAY': {
      const trip = makeTrip({ slug: 'tokyo-2026' })
      return validateFolder(trip, [makeDay({ trip: 'kyoto-2026' })])
    }
    case 'TAGS_PRESENT':
      return validateTrip({ ...makeTrip(), tags: ['x'] } as Trip)
    case 'DAY_NUM_MISMATCH': {
      const trip = makeTrip({
        start_date: '2026-07-15',
        end_date: '2026-07-16',
      })
      return validateFolder(trip, [
        makeDay({
          date: '2026-07-16',
          day_number: 1,
          items: [makeItem({ id: 'i2' })],
        }),
      ])
    }
    case 'TIME_DURATION':
      return validateDay(makeDay({ items: [makeItem({ time_start: 'noon' })] }))
    default:
      throw new Error(`No trigger defined for rule code: ${code}`)
  }
}
