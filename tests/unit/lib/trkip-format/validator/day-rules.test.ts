import { describe, it, expect } from 'vitest'
import { dayRules } from '@/lib/trkip-format/validator/rules/day-rules'
import type { Day, Item } from '@/lib/trkip-format/types/day'
import type { ValidationIssue } from '@/lib/trkip-format/types/common'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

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
  const rule = dayRules.find((r) => r.code === code)
  if (!rule) throw new Error(`Rule ${code} not found`)
  return rule
}

function checkRule(code: string, day: Day): readonly ValidationIssue[] {
  const result = findRule(code).check(day)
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
    const issues = checkRule(code, makeDay({ type: '' as 'day' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code, severity: 'error', field: 'type' })
  })

  it('returns null for valid type', () => {
    expect(checkRule(code, makeDay())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// INVALID_TYPE
// ---------------------------------------------------------------------------

describe('INVALID_TYPE', () => {
  const code = 'INVALID_TYPE'

  it('returns error when type is not "day"', () => {
    const issues = checkRule(code, makeDay({ type: 'trip' as 'day' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'error',
      field: 'type',
      value: 'trip',
    })
  })

  it('returns null for correct type', () => {
    expect(checkRule(code, makeDay())).toHaveLength(0)
  })

  it('skips when type is falsy', () => {
    expect(checkRule(code, makeDay({ type: '' as 'day' }))).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// MISSING_VERSION
// ---------------------------------------------------------------------------

describe('MISSING_VERSION', () => {
  const code = 'MISSING_VERSION'

  it('returns error when format_version is empty', () => {
    const issues = checkRule(code, makeDay({ format_version: '' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'error',
      field: 'format_version',
    })
  })

  it('returns warning for unknown format_version', () => {
    const issues = checkRule(code, makeDay({ format_version: '2.0' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code: 'UNKNOWN_VERSION',
      severity: 'warning',
      value: '2.0',
    })
  })

  it('returns null for valid format_version "1.0"', () => {
    expect(checkRule(code, makeDay())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// MISSING_DATE
// ---------------------------------------------------------------------------

describe('MISSING_DATE', () => {
  const code = 'MISSING_DATE'

  it('returns error when date is empty', () => {
    const issues = checkRule(code, makeDay({ date: '' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code, severity: 'error', field: 'date' })
  })

  it('returns null for valid date', () => {
    expect(checkRule(code, makeDay())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// INVALID_DATE
// ---------------------------------------------------------------------------

describe('INVALID_DATE', () => {
  const code = 'INVALID_DATE'

  it.each(['not-a-date', '2026-13-01', '2026-02-30', '04-10-2026'])(
    'returns error for invalid date "%s"',
    (badDate) => {
      const issues = checkRule(code, makeDay({ date: badDate }))
      expect(issues).toHaveLength(1)
      expect(issues[0]).toMatchObject({
        code,
        severity: 'error',
        field: 'date',
        value: badDate,
      })
    },
  )

  it('returns null for valid date', () => {
    expect(checkRule(code, makeDay())).toHaveLength(0)
  })

  it('skips when date is empty (MISSING_DATE handles that)', () => {
    expect(checkRule(code, makeDay({ date: '' }))).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// DUPLICATE_ID
// ---------------------------------------------------------------------------

describe('DUPLICATE_ID', () => {
  const code = 'DUPLICATE_ID'

  it('returns error for duplicate item IDs', () => {
    const issues = checkRule(
      code,
      makeDay({
        items: [
          makeItem({ id: 'dup-id' }),
          makeItem({ id: 'dup-id', name: 'Second' }),
        ],
      }),
    )
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      field: 'items[1].id',
      value: 'dup-id',
    })
  })

  it('returns multiple errors for multiple duplicates', () => {
    const issues = checkRule(
      code,
      makeDay({
        items: [
          makeItem({ id: 'a' }),
          makeItem({ id: 'a', name: 'Second' }),
          makeItem({ id: 'a', name: 'Third' }),
        ],
      }),
    )
    expect(issues).toHaveLength(2)
  })

  it('returns null when all IDs are unique', () => {
    const issues = checkRule(
      code,
      makeDay({
        items: [makeItem({ id: 'a' }), makeItem({ id: 'b' })],
      }),
    )
    expect(issues).toHaveLength(0)
  })

  it('returns null for single item', () => {
    expect(checkRule(code, makeDay())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// ITEM_RULES (delegated item validation)
// ---------------------------------------------------------------------------

describe('ITEM_RULES', () => {
  const code = 'ITEM_RULES'

  it('collects item-level errors from child rules', () => {
    const issues = checkRule(
      code,
      makeDay({
        items: [makeItem({ name: '', type: '' as 'activity' })],
      }),
    )
    expect(issues.some((i) => i.code === 'MISSING_NAME')).toBe(true)
    expect(issues.some((i) => i.code === 'MISSING_ITEM_TYPE')).toBe(true)
  })

  it('collects item-level warnings from child rules', () => {
    const issues = checkRule(
      code,
      makeDay({
        items: [makeItem({ time_start: 'noon', category: 'zorbing' })],
      }),
    )
    expect(issues.some((i) => i.code === 'TIME_DURATION')).toBe(true)
    expect(issues.some((i) => i.code === 'UNKNOWN_CATEGORY')).toBe(true)
  })

  it('returns null when all items are valid', () => {
    const issues = checkRule(
      code,
      makeDay({
        items: [makeItem({ cost: { amount: 100, currency: 'JPY' } })],
      }),
    )
    expect(issues).toHaveLength(0)
  })

  it('validates multiple items with correct index prefixes', () => {
    const issues = checkRule(
      code,
      makeDay({
        items: [makeItem({ name: '' }), makeItem({ id: 'b', name: '' })],
      }),
    )
    const fields = issues
      .filter((i) => i.code === 'MISSING_NAME')
      .map((i) => i.field)
    expect(fields).toContain('items[0].name')
    expect(fields).toContain('items[1].name')
  })
})

// ---------------------------------------------------------------------------
// Rule metadata
// ---------------------------------------------------------------------------

describe('dayRules metadata', () => {
  it('contains 7 rules (6 day + 1 ITEM_RULES delegate)', () => {
    expect(dayRules).toHaveLength(7)
  })

  it.each([
    { code: 'MISSING_TYPE', severity: 'error' },
    { code: 'INVALID_TYPE', severity: 'error' },
    { code: 'MISSING_VERSION', severity: 'error' },
    { code: 'MISSING_DATE', severity: 'error' },
    { code: 'INVALID_DATE', severity: 'error' },
    { code: 'DUPLICATE_ID', severity: 'warning' },
    { code: 'ITEM_RULES', severity: 'error' },
  ] as const)('rule $code has severity $severity', ({ code, severity }) => {
    const rule = findRule(code)
    expect(rule.severity).toBe(severity)
  })
})
