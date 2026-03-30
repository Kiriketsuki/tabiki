import { describe, it, expect } from 'vitest'
import { tripRules } from '@/lib/trkip-format/validator/rules/trip-rules'
import type { Trip } from '@/lib/trkip-format/types/trip'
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

function findRule(code: string) {
  const rule = tripRules.find((r) => r.code === code)
  if (!rule) throw new Error(`Rule ${code} not found`)
  return rule
}

function checkRule(code: string, trip: Trip): readonly ValidationIssue[] {
  const result = findRule(code).check(trip)
  if (result === null) return []
  if (Array.isArray(result)) return result
  return [result as ValidationIssue]
}

// ---------------------------------------------------------------------------
// MISSING_TYPE
// ---------------------------------------------------------------------------

describe('MISSING_TYPE', () => {
  const code = 'MISSING_TYPE'

  it('returns error when type is empty', () => {
    const issues = checkRule(code, makeTrip({ type: '' as 'trip' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code, severity: 'error', field: 'type' })
  })

  it('returns null for valid type', () => {
    const issues = checkRule(code, makeTrip())
    expect(issues).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// INVALID_TYPE
// ---------------------------------------------------------------------------

describe('INVALID_TYPE', () => {
  const code = 'INVALID_TYPE'

  it('returns error when type is not "trip"', () => {
    const issues = checkRule(code, makeTrip({ type: 'day' as 'trip' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'error',
      field: 'type',
      value: 'day',
    })
  })

  it('returns null for correct type', () => {
    const issues = checkRule(code, makeTrip())
    expect(issues).toHaveLength(0)
  })

  it('skips when type is falsy (MISSING_TYPE handles that)', () => {
    const issues = checkRule(code, makeTrip({ type: '' as 'trip' }))
    expect(issues).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// MISSING_VERSION
// ---------------------------------------------------------------------------

describe('MISSING_VERSION', () => {
  const code = 'MISSING_VERSION'

  it('returns error when format_version is empty', () => {
    const issues = checkRule(code, makeTrip({ format_version: '' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'error',
      field: 'format_version',
    })
  })

  it('returns warning for unknown format_version', () => {
    const issues = checkRule(code, makeTrip({ format_version: '99.0' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code: 'UNKNOWN_VERSION',
      severity: 'warning',
      field: 'format_version',
      value: '99.0',
    })
  })

  it('returns null for valid format_version "1.0"', () => {
    const issues = checkRule(code, makeTrip())
    expect(issues).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// MISSING_DATE
// ---------------------------------------------------------------------------

describe('MISSING_DATE', () => {
  const code = 'MISSING_DATE'

  it('returns error when start_date is missing (empty string)', () => {
    const issues = checkRule(code, makeTrip({ start_date: '' }))
    const match = issues.find((i) => i.field === 'start_date')
    expect(match).toBeDefined()
    expect(match!.code).toBe('MISSING_DATE')
    expect(match!.severity).toBe('error')
  })

  it('returns error when end_date is missing (empty string)', () => {
    const issues = checkRule(code, makeTrip({ end_date: '' }))
    const match = issues.find((i) => i.field === 'end_date')
    expect(match).toBeDefined()
    expect(match!.code).toBe('MISSING_DATE')
  })

  it('returns two errors when both dates are missing', () => {
    const issues = checkRule(code, makeTrip({ start_date: '', end_date: '' }))
    expect(issues).toHaveLength(2)
  })

  it('returns null for valid dates', () => {
    const issues = checkRule(code, makeTrip())
    expect(issues).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// INVALID_DATE
// ---------------------------------------------------------------------------

describe('INVALID_DATE', () => {
  const code = 'INVALID_DATE'

  it.each([
    { field: 'start_date', value: 'not-a-date' },
    { field: 'end_date', value: '2026-13-01' },
    { field: 'start_date', value: '2026-02-30' },
    { field: 'end_date', value: '04-10-2026' },
  ])('returns error for invalid $field = "$value"', ({ field, value }) => {
    const issues = checkRule(code, makeTrip({ [field]: value }))
    const match = issues.find((i) => i.field === field)
    expect(match).toBeDefined()
    expect(match!.severity).toBe('error')
    expect(match!.value).toBe(value)
  })

  it('returns two errors when both dates are invalid', () => {
    const issues = checkRule(
      code,
      makeTrip({ start_date: 'bad', end_date: 'bad' }),
    )
    expect(issues).toHaveLength(2)
  })

  it('returns null for valid dates', () => {
    const issues = checkRule(code, makeTrip())
    expect(issues).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// DATE_ORDER
// ---------------------------------------------------------------------------

describe('DATE_ORDER', () => {
  const code = 'DATE_ORDER'

  it('returns warning when end_date is before start_date', () => {
    const issues = checkRule(
      code,
      makeTrip({ start_date: '2026-07-20', end_date: '2026-07-15' }),
    )
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      field: 'end_date',
    })
  })

  it('returns null when dates are in correct order', () => {
    const issues = checkRule(code, makeTrip())
    expect(issues).toHaveLength(0)
  })

  it('returns null when dates are equal', () => {
    const issues = checkRule(
      code,
      makeTrip({ start_date: '2026-07-15', end_date: '2026-07-15' }),
    )
    expect(issues).toHaveLength(0)
  })

  it('returns null when start_date is invalid (INVALID_DATE handles that)', () => {
    const issues = checkRule(code, makeTrip({ start_date: 'bad' }))
    expect(issues).toHaveLength(0)
  })

  it('returns null when dates are missing (MISSING_DATE handles that)', () => {
    const issues = checkRule(code, makeTrip({ start_date: '' }))
    expect(issues).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// TAGS_PRESENT
// ---------------------------------------------------------------------------

describe('TAGS_PRESENT', () => {
  const code = 'TAGS_PRESENT'

  it('returns warning when tags array is non-empty', () => {
    const trip = { ...makeTrip(), tags: ['beach', 'culture'] } as Trip
    const issues = checkRule(code, trip)
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      field: 'tags',
    })
    expect(issues[0].value).toEqual(['beach', 'culture'])
  })

  it('returns null when tags is empty array', () => {
    const trip = { ...makeTrip(), tags: [] } as Trip
    const issues = checkRule(code, trip)
    expect(issues).toHaveLength(0)
  })

  it('returns null when tags is absent', () => {
    const issues = checkRule(code, makeTrip())
    expect(issues).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Rule metadata
// ---------------------------------------------------------------------------

describe('tripRules metadata', () => {
  it('contains exactly 7 rules', () => {
    expect(tripRules).toHaveLength(7)
  })

  it.each([
    { code: 'MISSING_TYPE', severity: 'error' },
    { code: 'INVALID_TYPE', severity: 'error' },
    { code: 'MISSING_VERSION', severity: 'error' },
    { code: 'MISSING_DATE', severity: 'error' },
    { code: 'INVALID_DATE', severity: 'error' },
    { code: 'DATE_ORDER', severity: 'warning' },
    { code: 'TAGS_PRESENT', severity: 'warning' },
  ] as const)('rule $code has severity $severity', ({ code, severity }) => {
    const rule = findRule(code)
    expect(rule.severity).toBe(severity)
  })
})
