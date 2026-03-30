import { describe, it, expect } from 'vitest'
import { createItemRules } from '@/lib/trkip-format/validator/rules/item-rules'
import type { Item } from '@/lib/trkip-format/types/day'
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

function checkRule(
  code: string,
  item: Item,
  index = 0,
): readonly ValidationIssue[] {
  const rules = createItemRules(index)
  const rule = rules.find((r) => r.code === code)
  if (!rule) throw new Error(`Rule ${code} not found`)
  const result = rule.check(item)
  if (result === null) return []
  if (Array.isArray(result)) return result
  return [result as ValidationIssue]
}

// ---------------------------------------------------------------------------
// MISSING_NAME
// ---------------------------------------------------------------------------

describe('MISSING_NAME', () => {
  const code = 'MISSING_NAME'

  it('returns error when name is empty string', () => {
    const issues = checkRule(code, makeItem({ name: '' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'error',
      field: 'items[0].name',
    })
  })

  it('returns null for valid name', () => {
    expect(checkRule(code, makeItem())).toHaveLength(0)
  })

  it('uses correct index prefix', () => {
    const issues = checkRule(code, makeItem({ name: '' }), 3)
    expect(issues[0].field).toBe('items[3].name')
  })
})

// ---------------------------------------------------------------------------
// MISSING_ITEM_TYPE
// ---------------------------------------------------------------------------

describe('MISSING_ITEM_TYPE', () => {
  const code = 'MISSING_ITEM_TYPE'

  it('returns error when type is empty', () => {
    const issues = checkRule(code, makeItem({ type: '' as 'activity' }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'error',
      field: 'items[0].type',
    })
  })

  it('returns null for valid type', () => {
    expect(checkRule(code, makeItem())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// INVALID_ITEM_TYPE
// ---------------------------------------------------------------------------

describe('INVALID_ITEM_TYPE', () => {
  const code = 'INVALID_ITEM_TYPE'

  it.each(['sightseeing', 'swimming', 'unknown'])(
    'returns error for invalid type "%s"',
    (badType) => {
      const issues = checkRule(code, makeItem({ type: badType as 'activity' }))
      expect(issues).toHaveLength(1)
      expect(issues[0]).toMatchObject({
        code,
        severity: 'error',
        value: badType,
      })
    },
  )

  it.each(['activity', 'meal', 'transport', 'stay', 'shopping', 'rest'])(
    'returns null for valid type "%s"',
    (goodType) => {
      expect(
        checkRule(code, makeItem({ type: goodType as 'activity' })),
      ).toHaveLength(0)
    },
  )

  it('skips when type is falsy (MISSING_ITEM_TYPE handles that)', () => {
    expect(checkRule(code, makeItem({ type: '' as 'activity' }))).toHaveLength(
      0,
    )
  })
})

// ---------------------------------------------------------------------------
// MISSING_COORDS
// ---------------------------------------------------------------------------

describe('MISSING_COORDS', () => {
  const code = 'MISSING_COORDS'

  it('returns warning when location has no lat/lng', () => {
    const issues = checkRule(code, makeItem({ location: { name: 'Shrine' } }))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code, severity: 'warning' })
  })

  it('returns warning when location has lat but no lng', () => {
    const issues = checkRule(
      code,
      makeItem({ location: { name: 'X', lat: 35.6 } }),
    )
    expect(issues).toHaveLength(1)
  })

  it('returns warning when location has lng but no lat', () => {
    const issues = checkRule(
      code,
      makeItem({ location: { name: 'X', lng: 139.7 } }),
    )
    expect(issues).toHaveLength(1)
  })

  it('returns null when both coords present', () => {
    expect(
      checkRule(
        code,
        makeItem({ location: { name: 'X', lat: 35.6, lng: 139.7 } }),
      ),
    ).toHaveLength(0)
  })

  it('returns null when no location', () => {
    expect(checkRule(code, makeItem())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// ZERO_COORDS
// ---------------------------------------------------------------------------

describe('ZERO_COORDS', () => {
  const code = 'ZERO_COORDS'

  it('returns warning when lat and lng are both 0', () => {
    const issues = checkRule(
      code,
      makeItem({ location: { name: 'Null Island', lat: 0, lng: 0 } }),
    )
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code,
      severity: 'warning',
      value: { lat: 0, lng: 0 },
    })
  })

  it('returns null when only lat is 0', () => {
    expect(
      checkRule(code, makeItem({ location: { name: 'X', lat: 0, lng: 10 } })),
    ).toHaveLength(0)
  })

  it('returns null when only lng is 0', () => {
    expect(
      checkRule(code, makeItem({ location: { name: 'X', lat: 10, lng: 0 } })),
    ).toHaveLength(0)
  })

  it('returns null when no location', () => {
    expect(checkRule(code, makeItem())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// MISSING_COST
// ---------------------------------------------------------------------------

describe('MISSING_COST', () => {
  const code = 'MISSING_COST'

  it('returns warning when cost is undefined', () => {
    const issues = checkRule(code, makeItem())
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code, severity: 'warning' })
  })

  it('returns null when cost is present', () => {
    expect(
      checkRule(code, makeItem({ cost: { amount: 500, currency: 'JPY' } })),
    ).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// UNKNOWN_CATEGORY
// ---------------------------------------------------------------------------

describe('UNKNOWN_CATEGORY', () => {
  const code = 'UNKNOWN_CATEGORY'

  it.each(['zorbing', 'bungee', 'xyzzy'])(
    'returns warning for unknown category "%s"',
    (cat) => {
      const issues = checkRule(code, makeItem({ category: cat }))
      expect(issues).toHaveLength(1)
      expect(issues[0]).toMatchObject({ code, severity: 'warning', value: cat })
    },
  )

  it.each(['sightseeing', 'lunch', 'hotel', 'flight'])(
    'returns null for known category "%s"',
    (cat) => {
      expect(checkRule(code, makeItem({ category: cat }))).toHaveLength(0)
    },
  )

  it('returns null when category is absent', () => {
    expect(checkRule(code, makeItem())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// TIME_DURATION
// ---------------------------------------------------------------------------

describe('TIME_DURATION', () => {
  const code = 'TIME_DURATION'

  it.each([
    { field: 'time_start', value: 'noon' },
    { field: 'time_start', value: '25:00' },
    { field: 'time_start', value: '9:30' },
    { field: 'time_end', value: 'evening' },
    { field: 'time_end', value: '12:60' },
  ])('returns warning for invalid $field = "$value"', ({ field, value }) => {
    const issues = checkRule(code, makeItem({ [field]: value }))
    const match = issues.find((i) => i.field?.includes(field))
    expect(match).toBeDefined()
    expect(match!.severity).toBe('warning')
  })

  it('returns two warnings when both times are invalid', () => {
    const issues = checkRule(
      code,
      makeItem({ time_start: 'bad', time_end: 'bad' }),
    )
    expect(issues).toHaveLength(2)
  })

  it.each(['09:30', '00:00', '23:59'])(
    'returns null for valid time_start "%s"',
    (t) => {
      expect(checkRule(code, makeItem({ time_start: t }))).toHaveLength(0)
    },
  )

  it('returns null when times are absent', () => {
    expect(checkRule(code, makeItem())).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Rule factory metadata
// ---------------------------------------------------------------------------

describe('createItemRules', () => {
  it('returns exactly 8 rules', () => {
    expect(createItemRules(0)).toHaveLength(8)
  })

  it('prefixes fields with the given index', () => {
    const rules = createItemRules(5)
    const nameRule = rules.find((r) => r.code === 'MISSING_NAME')!
    const issues = nameRule.check(makeItem({ name: '' }))
    const issue = Array.isArray(issues) ? issues[0] : issues
    expect(issue!.field).toBe('items[5].name')
  })
})
