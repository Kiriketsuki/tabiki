import { describe, it, expect } from 'vitest'
import {
  folderRules,
  type FolderInput,
} from '@/lib/trkip-format/validator/rules/folder-rules'
import type { Trip } from '@/lib/trkip-format/types/trip'
import type { Day, Item } from '@/lib/trkip-format/types/day'
import type { ValidationIssue } from '@/lib/trkip-format/types/common'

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

function findRule(code: string) {
  const rule = folderRules.find((r) => r.code === code)
  if (!rule) throw new Error(`Rule ${code} not found`)
  return rule
}

function checkRule(
  code: string,
  input: FolderInput,
): readonly ValidationIssue[] {
  const result = findRule(code).check(input)
  if (result === null) return []
  if (Array.isArray(result)) return result
  return [result as ValidationIssue]
}

// ---------------------------------------------------------------------------
// MISSING_TRIP
// ---------------------------------------------------------------------------

describe('MISSING_TRIP', () => {
  const code = 'MISSING_TRIP'

  it('returns warning when trip is null', () => {
    const issues = checkRule(code, { trip: null, days: [makeDay()] })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code, severity: 'warning' })
  })

  it('returns null when trip is present', () => {
    expect(checkRule(code, { trip: makeTrip(), days: [] })).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// ORPHAN_DAY
// ---------------------------------------------------------------------------

describe('ORPHAN_DAY', () => {
  const code = 'ORPHAN_DAY'

  it('returns warning when day.trip does not match trip.slug', () => {
    const issues = checkRule(code, {
      trip: makeTrip({ slug: 'tokyo-2026' }),
      days: [makeDay({ trip: 'kyoto-2026' })],
    })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      value: 'kyoto-2026',
    })
  })

  it('returns multiple warnings for multiple orphan days', () => {
    const issues = checkRule(code, {
      trip: makeTrip({ slug: 'tokyo-2026' }),
      days: [
        makeDay({ trip: 'kyoto-2026' }),
        makeDay({
          trip: 'osaka-2026',
          date: '2026-07-16',
          day_number: 2,
          items: [makeItem({ id: 'b' })],
        }),
      ],
    })
    expect(issues).toHaveLength(2)
  })

  it('returns null when all days match trip slug', () => {
    expect(
      checkRule(code, {
        trip: makeTrip({ slug: 'tokyo-2026' }),
        days: [makeDay({ trip: 'tokyo-2026' })],
      }),
    ).toHaveLength(0)
  })

  it('returns null when trip is null (MISSING_TRIP handles that)', () => {
    expect(checkRule(code, { trip: null, days: [makeDay()] })).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// DAY_NUM_MISMATCH
// ---------------------------------------------------------------------------

describe('DAY_NUM_MISMATCH', () => {
  const code = 'DAY_NUM_MISMATCH'

  it('returns warning when day_number does not match position from trip start', () => {
    const issues = checkRule(code, {
      trip: makeTrip({ start_date: '2026-07-15' }),
      days: [makeDay({ date: '2026-07-16', day_number: 1 })],
    })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      field: 'day_number',
      value: 1,
    })
  })

  it('returns null when day_number matches expected position', () => {
    expect(
      checkRule(code, {
        trip: makeTrip({ start_date: '2026-07-15' }),
        days: [
          makeDay({ date: '2026-07-15', day_number: 1 }),
          makeDay({
            date: '2026-07-16',
            day_number: 2,
            items: [makeItem({ id: 'b' })],
          }),
        ],
      }),
    ).toHaveLength(0)
  })

  it('returns null when trip is null', () => {
    expect(checkRule(code, { trip: null, days: [makeDay()] })).toHaveLength(0)
  })

  it('skips days with invalid dates', () => {
    expect(
      checkRule(code, {
        trip: makeTrip({ start_date: '2026-07-15' }),
        days: [makeDay({ date: 'bad-date', day_number: 99 })],
      }),
    ).toHaveLength(0)
  })

  it('skips when trip start_date is invalid', () => {
    expect(
      checkRule(code, {
        trip: makeTrip({ start_date: 'invalid' }),
        days: [makeDay({ date: '2026-07-15', day_number: 1 })],
      }),
    ).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// DAY_COUNT
// ---------------------------------------------------------------------------

describe('DAY_COUNT', () => {
  const code = 'DAY_COUNT'

  it('returns warning when day count does not match trip span', () => {
    const issues = checkRule(code, {
      trip: makeTrip({ start_date: '2026-07-15', end_date: '2026-07-17' }),
      days: [makeDay()],
    })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      value: { expected: 3, actual: 1 },
    })
  })

  it('returns null when day count matches trip span', () => {
    expect(
      checkRule(code, {
        trip: makeTrip({ start_date: '2026-07-15', end_date: '2026-07-17' }),
        days: [
          makeDay({ date: '2026-07-15', day_number: 1 }),
          makeDay({
            date: '2026-07-16',
            day_number: 2,
            items: [makeItem({ id: 'b' })],
          }),
          makeDay({
            date: '2026-07-17',
            day_number: 3,
            items: [makeItem({ id: 'c' })],
          }),
        ],
      }),
    ).toHaveLength(0)
  })

  it('returns null when trip is null', () => {
    expect(checkRule(code, { trip: null, days: [makeDay()] })).toHaveLength(0)
  })

  it('skips when trip dates are invalid', () => {
    expect(
      checkRule(code, {
        trip: makeTrip({ start_date: 'bad', end_date: 'bad' }),
        days: [],
      }),
    ).toHaveLength(0)
  })

  it('handles single-day trip (start == end)', () => {
    expect(
      checkRule(code, {
        trip: makeTrip({ start_date: '2026-07-15', end_date: '2026-07-15' }),
        days: [makeDay()],
      }),
    ).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// DATE_GAP
// ---------------------------------------------------------------------------

describe('DATE_GAP', () => {
  const code = 'DATE_GAP'

  it('returns warning when there is a gap between consecutive days', () => {
    const issues = checkRule(code, {
      trip: makeTrip(),
      days: [
        makeDay({ date: '2026-07-15', day_number: 1 }),
        makeDay({
          date: '2026-07-18',
          day_number: 4,
          items: [makeItem({ id: 'b' })],
        }),
      ],
    })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      value: { from: '2026-07-15', to: '2026-07-18' },
    })
  })

  it('returns multiple warnings for multiple gaps', () => {
    const issues = checkRule(code, {
      trip: makeTrip(),
      days: [
        makeDay({ date: '2026-07-15', day_number: 1 }),
        makeDay({
          date: '2026-07-18',
          day_number: 4,
          items: [makeItem({ id: 'b' })],
        }),
        makeDay({
          date: '2026-07-21',
          day_number: 7,
          items: [makeItem({ id: 'c' })],
        }),
      ],
    })
    expect(issues).toHaveLength(2)
  })

  it('returns null for consecutive days (no gaps)', () => {
    expect(
      checkRule(code, {
        trip: makeTrip(),
        days: [
          makeDay({ date: '2026-07-15', day_number: 1 }),
          makeDay({
            date: '2026-07-16',
            day_number: 2,
            items: [makeItem({ id: 'b' })],
          }),
          makeDay({
            date: '2026-07-17',
            day_number: 3,
            items: [makeItem({ id: 'c' })],
          }),
        ],
      }),
    ).toHaveLength(0)
  })

  it('returns null when trip is null', () => {
    expect(checkRule(code, { trip: null, days: [makeDay()] })).toHaveLength(0)
  })

  it('returns null for fewer than 2 days', () => {
    expect(
      checkRule(code, { trip: makeTrip(), days: [makeDay()] }),
    ).toHaveLength(0)
  })

  it('sorts days by date before checking gaps', () => {
    const issues = checkRule(code, {
      trip: makeTrip(),
      days: [
        makeDay({
          date: '2026-07-18',
          day_number: 4,
          items: [makeItem({ id: 'b' })],
        }),
        makeDay({ date: '2026-07-15', day_number: 1 }),
      ],
    })
    expect(issues).toHaveLength(1)
  })

  it('skips days with invalid dates', () => {
    expect(
      checkRule(code, {
        trip: makeTrip(),
        days: [
          makeDay({ date: '2026-07-15', day_number: 1 }),
          makeDay({
            date: 'bad-date',
            day_number: 2,
            items: [makeItem({ id: 'b' })],
          }),
          makeDay({
            date: '2026-07-16',
            day_number: 3,
            items: [makeItem({ id: 'c' })],
          }),
        ],
      }),
    ).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Rule metadata
// ---------------------------------------------------------------------------

describe('folderRules metadata', () => {
  it('contains exactly 5 rules', () => {
    expect(folderRules).toHaveLength(5)
  })

  it.each([
    { code: 'MISSING_TRIP', severity: 'warning' },
    { code: 'ORPHAN_DAY', severity: 'warning' },
    { code: 'DAY_NUM_MISMATCH', severity: 'warning' },
    { code: 'DAY_COUNT', severity: 'warning' },
    { code: 'DATE_GAP', severity: 'warning' },
  ] as const)('rule $code has severity $severity', ({ code, severity }) => {
    const rule = findRule(code)
    expect(rule.severity).toBe(severity)
  })
})
