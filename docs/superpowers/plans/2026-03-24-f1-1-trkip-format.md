# F1.1: .trkip Format Library — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a pure TypeScript library at `src/lib/trkip-format/` that parses and serializes `.trkip` files (YAML frontmatter + markdown body) with two-tier validation.

**Architecture:** Pure TS library with zero Vue/SQLite/filesystem dependencies. Parsers take raw strings, serializers return raw strings, folder-level operations use `Map<string, string>` for I/O. All outputs are immutable. Validation is two-tier: errors reject (data: null), warnings accept with issues.

**Tech Stack:** TypeScript, `yaml` (YAML parse/stringify), `nanoid` (ID generation), Vitest (testing)

**Spec:** [`docs/superpowers/specs/2026-03-24-f1-1-trkip-format-design.md`](../specs/2026-03-24-f1-1-trkip-format-design.md)

---

## File Map

| File                                                               | Responsibility                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `src/lib/trkip-format/types/common.ts`                             | `ParseResult<T>`, `ValidationResult`, `ValidationIssue`, `TripFolder`  |
| `src/lib/trkip-format/types/trip.ts`                               | `Trip`, `Destination`, `TripStatus`                                    |
| `src/lib/trkip-format/types/day.ts`                                | `Day`, `Item`, `ItemType`, `Location`, `Cost`                          |
| `src/lib/trkip-format/types/index.ts`                              | Re-exports all types                                                   |
| `src/lib/trkip-format/constants.ts`                                | `ITEM_TYPES`, `COMMON_CATEGORIES`, `FORMAT_VERSION`, `TRIP_STATUSES`   |
| `src/lib/trkip-format/ids/generate-id.ts`                          | `slugify()`, `generateItemId()`, `generateTripSlug()`                  |
| `src/lib/trkip-format/validation/validate.ts`                      | `validateDate()`, `validateTime()`, `validateTrip()`, `validateDay()`  |
| `src/lib/trkip-format/parser/frontmatter.ts`                       | `parseFrontmatter()` — split raw text into YAML object + markdown body |
| `src/lib/trkip-format/parser/trip-parser.ts`                       | `parseTrip()` — raw string → `ParseResult<Trip>`                       |
| `src/lib/trkip-format/parser/day-parser.ts`                        | `parseDay()` — raw string → `ParseResult<Day>`                         |
| `src/lib/trkip-format/parser/folder-parser.ts`                     | `parseFolder()` — `Map<string, string>` → `ParseResult<TripFolder>`    |
| `src/lib/trkip-format/serializer/trip-serializer.ts`               | `serializeTrip()` — `Trip` → string                                    |
| `src/lib/trkip-format/serializer/day-serializer.ts`                | `serializeDay()` — `Day` → string                                      |
| `src/lib/trkip-format/serializer/folder-serializer.ts`             | `serializeFolder()` — `TripFolder` → `Map<string, string>`             |
| `src/lib/trkip-format/index.ts`                                    | Public API re-exports                                                  |
| `tests/unit/lib/trkip-format/constants.test.ts`                    | Tests for constants                                                    |
| `tests/unit/lib/trkip-format/ids/generate-id.test.ts`              | Tests for slugify and ID generation                                    |
| `tests/unit/lib/trkip-format/validation/validate.test.ts`          | Tests for validation rules                                             |
| `tests/unit/lib/trkip-format/parser/frontmatter.test.ts`           | Tests for frontmatter extraction                                       |
| `tests/unit/lib/trkip-format/parser/trip-parser.test.ts`           | Tests for trip parsing + validation                                    |
| `tests/unit/lib/trkip-format/parser/day-parser.test.ts`            | Tests for day parsing + validation                                     |
| `tests/unit/lib/trkip-format/parser/folder-parser.test.ts`         | Tests for folder parsing                                               |
| `tests/unit/lib/trkip-format/serializer/trip-serializer.test.ts`   | Tests for trip serialization                                           |
| `tests/unit/lib/trkip-format/serializer/day-serializer.test.ts`    | Tests for day serialization                                            |
| `tests/unit/lib/trkip-format/serializer/folder-serializer.test.ts` | Tests for folder serialization                                         |
| `tests/unit/lib/trkip-format/roundtrip.test.ts`                    | End-to-end roundtrip: serialize → parse → assert equality              |

---

### Task 0: Install dependencies

**Files:**

- Modify: `package.json`

- [ ] **Step 1: Install yaml and nanoid**

```bash
npm install yaml nanoid
```

- [ ] **Step 2: Verify installation**

```bash
npm ls yaml nanoid
```

Expected: Both packages listed without errors

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add yaml and nanoid dependencies for trkip-format library"
```

---

### Task 1: Define TypeScript interfaces and constants

**Files:**

- Create: `src/lib/trkip-format/types/common.ts`
- Create: `src/lib/trkip-format/types/trip.ts`
- Create: `src/lib/trkip-format/types/day.ts`
- Create: `src/lib/trkip-format/types/index.ts`
- Create: `src/lib/trkip-format/constants.ts`
- Create: `tests/unit/lib/trkip-format/constants.test.ts`

- [ ] **Step 1: Write constants test**

```typescript
// tests/unit/lib/trkip-format/constants.test.ts
import { describe, it, expect } from 'vitest'
import {
  ITEM_TYPES,
  FORMAT_VERSION,
  TRIP_STATUSES,
} from '@/lib/trkip-format/constants'

describe('constants', () => {
  it('ITEM_TYPES contains all six types', () => {
    expect(ITEM_TYPES).toEqual([
      'activity',
      'meal',
      'transport',
      'stay',
      'shopping',
      'rest',
    ])
  })

  it('FORMAT_VERSION is "1.0"', () => {
    expect(FORMAT_VERSION).toBe('1.0')
  })

  it('TRIP_STATUSES contains planning, active, completed', () => {
    expect(TRIP_STATUSES).toEqual(['planning', 'active', 'completed'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/constants.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Create types/common.ts**

```typescript
// src/lib/trkip-format/types/common.ts
export interface ValidationIssue {
  readonly field: string
  readonly message: string
  readonly value?: unknown
}

export interface ValidationResult {
  readonly errors: readonly ValidationIssue[]
  readonly warnings: readonly ValidationIssue[]
}

export interface ParseResult<T> {
  readonly data: T | null
  readonly validation: ValidationResult
}

export interface TripFolder {
  readonly trip: import('./trip').Trip
  readonly days: readonly import('./day').Day[]
}
```

- [ ] **Step 4: Create types/trip.ts**

```typescript
// src/lib/trkip-format/types/trip.ts
export type TripStatus = 'planning' | 'active' | 'completed'

export interface Destination {
  readonly name: string
  readonly lat: number
  readonly lng: number
  readonly country?: string
  readonly [key: string]: unknown // forward-compat
}

export interface Trip {
  readonly type: 'trip'
  readonly format_version: string
  readonly name: string
  readonly slug: string
  readonly start_date: string
  readonly end_date: string
  readonly home_currency: string
  readonly destinations: readonly Destination[]
  readonly status?: TripStatus
  readonly body: string // markdown body, opaque
  readonly [key: string]: unknown // forward-compat unknown fields
}
```

- [ ] **Step 5: Create types/day.ts**

```typescript
// src/lib/trkip-format/types/day.ts
export type ItemType =
  | 'activity'
  | 'meal'
  | 'transport'
  | 'stay'
  | 'shopping'
  | 'rest'

export interface Location {
  readonly name: string
  readonly address?: string
  readonly lat?: number
  readonly lng?: number
  readonly place_id?: string
  readonly [key: string]: unknown
}

export interface Cost {
  readonly amount: number
  readonly currency: string
  readonly [key: string]: unknown
}

export interface Item {
  readonly id: string
  readonly type: ItemType
  readonly name: string
  readonly time_start?: string
  readonly time_end?: string
  readonly duration?: number
  readonly location?: Location
  readonly cost?: Cost
  readonly category?: string
  readonly booked?: boolean
  readonly [key: string]: unknown
}

export interface Day {
  readonly type: 'day'
  readonly format_version: string
  readonly trip: string
  readonly date: string
  readonly day_number: number
  readonly items: readonly Item[]
  readonly title?: string
  readonly cities?: readonly string[]
  readonly body: string
  readonly [key: string]: unknown
}
```

- [ ] **Step 6: Create types/index.ts**

```typescript
// src/lib/trkip-format/types/index.ts
export type {
  ValidationIssue,
  ValidationResult,
  ParseResult,
  TripFolder,
} from './common'
export type { Trip, Destination, TripStatus } from './trip'
export type { Day, Item, ItemType, Location, Cost } from './day'
```

- [ ] **Step 7: Create constants.ts**

```typescript
// src/lib/trkip-format/constants.ts
import type { ItemType, TripStatus } from './types'

export const FORMAT_VERSION = '1.0'

export const ITEM_TYPES: readonly ItemType[] = [
  'activity',
  'meal',
  'transport',
  'stay',
  'shopping',
  'rest',
] as const

export const TRIP_STATUSES: readonly TripStatus[] = [
  'planning',
  'active',
  'completed',
] as const

export const COMMON_CATEGORIES = [
  'sightseeing',
  'temple',
  'museum',
  'park',
  'beach',
  'shopping',
  'nightlife',
  'breakfast',
  'lunch',
  'dinner',
  'snack',
  'cafe',
  'flight',
  'train',
  'bus',
  'taxi',
  'walk',
  'hotel',
  'hostel',
  'airbnb',
] as const
```

- [ ] **Step 8: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/constants.test.ts
```

Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/lib/trkip-format/types/ src/lib/trkip-format/constants.ts tests/unit/lib/trkip-format/constants.test.ts
git commit -m "feat(trkip-format): define TypeScript interfaces and constants"
```

---

### Task 2: Implement ID generation

**Files:**

- Create: `src/lib/trkip-format/ids/generate-id.ts`
- Create: `tests/unit/lib/trkip-format/ids/generate-id.test.ts`

- [ ] **Step 1: Write tests for slugify and ID generation**

```typescript
// tests/unit/lib/trkip-format/ids/generate-id.test.ts
import { describe, it, expect } from 'vitest'
import {
  slugify,
  generateItemId,
  generateTripSlug,
} from '@/lib/trkip-format/ids/generate-id'

describe('slugify', () => {
  it('lowercases and replaces spaces with hyphens', () => {
    expect(slugify('Meiji Shrine')).toBe('meiji-shrine')
  })

  it('strips non-alphanumeric-hyphen characters', () => {
    expect(slugify("Tokyo & Kyoto — Spring '26")).toBe('tokyo-kyoto-spring-26')
  })

  it('collapses consecutive hyphens', () => {
    expect(slugify('foo---bar')).toBe('foo-bar')
  })

  it('trims leading and trailing hyphens', () => {
    expect(slugify('--hello--')).toBe('hello')
  })

  it('truncates at word boundary when maxLength is set', () => {
    const long = 'this is a very long name that exceeds the limit'
    const result = slugify(long, 20)
    expect(result.length).toBeLessThanOrEqual(20)
    expect(result).not.toEndWith('-')
  })

  it('handles empty string', () => {
    expect(slugify('')).toBe('')
  })
})

describe('generateTripSlug', () => {
  it('produces a slug from trip name', () => {
    expect(generateTripSlug('Tokyo & Kyoto Spring 2026')).toBe(
      'tokyo-kyoto-spring-2026',
    )
  })

  it('caps at 50 characters', () => {
    const long = 'A'.repeat(60) + ' Trip'
    const slug = generateTripSlug(long)
    expect(slug.length).toBeLessThanOrEqual(50)
  })
})

describe('generateItemId', () => {
  it('produces slug-nanoid format', () => {
    const id = generateItemId('Meiji Shrine')
    expect(id).toMatch(/^meiji-shrine-[a-z0-9]{4}$/)
  })

  it('caps slug portion at 36 chars', () => {
    const long = 'A very long item name that is quite wordy and exceeds limits'
    const id = generateItemId(long)
    // slug (<=36) + '-' (1) + nanoid (4) = max 41
    expect(id.length).toBeLessThanOrEqual(41)
  })

  it('total max is 41 characters', () => {
    const long = 'A'.repeat(100)
    const id = generateItemId(long)
    expect(id.length).toBeLessThanOrEqual(41)
  })

  it('generates unique IDs on repeated calls', () => {
    const ids = new Set(
      Array.from({ length: 100 }, () => generateItemId('Test')),
    )
    expect(ids.size).toBe(100)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/ids/generate-id.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement generate-id.ts**

```typescript
// src/lib/trkip-format/ids/generate-id.ts
import { customAlphabet } from 'nanoid'

const nanoid = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 4)

export function slugify(input: string, maxLength?: number): string {
  let slug = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')

  if (maxLength !== undefined && slug.length > maxLength) {
    slug = slug.slice(0, maxLength)
    // Truncate at last hyphen to avoid cutting mid-word
    const lastHyphen = slug.lastIndexOf('-')
    if (lastHyphen > 0) {
      slug = slug.slice(0, lastHyphen)
    }
    slug = slug.replace(/-+$/, '')
  }

  return slug
}

export function generateTripSlug(name: string): string {
  return slugify(name, 50)
}

export function generateItemId(name: string): string {
  const slug = slugify(name, 36)
  return `${slug}-${nanoid()}`
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/ids/generate-id.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/ids/ tests/unit/lib/trkip-format/ids/
git commit -m "feat(trkip-format): implement slugify and ID generation"
```

---

### Task 3: Implement validation rules

**Files:**

- Create: `src/lib/trkip-format/validation/validate.ts`
- Create: `tests/unit/lib/trkip-format/validation/validate.test.ts`

- [ ] **Step 1: Write validation tests**

```typescript
// tests/unit/lib/trkip-format/validation/validate.test.ts
import { describe, it, expect } from 'vitest'
import {
  isValidDate,
  isValidTime,
  isValidItemType,
  isValidTripStatus,
  validateTripFields,
  validateDayFields,
} from '@/lib/trkip-format/validation/validate'

describe('isValidDate', () => {
  it('accepts YYYY-MM-DD format', () => {
    expect(isValidDate('2026-04-10')).toBe(true)
  })

  it('rejects invalid dates', () => {
    expect(isValidDate('2026-13-01')).toBe(false)
    expect(isValidDate('not-a-date')).toBe(false)
    expect(isValidDate('2026/04/10')).toBe(false)
  })
})

describe('isValidTime', () => {
  it('accepts HH:MM format', () => {
    expect(isValidTime('09:30')).toBe(true)
    expect(isValidTime('23:59')).toBe(true)
  })

  it('rejects invalid times', () => {
    expect(isValidTime('25:00')).toBe(false)
    expect(isValidTime('9:30')).toBe(false)
    expect(isValidTime('noon')).toBe(false)
  })
})

describe('isValidItemType', () => {
  it('accepts known types', () => {
    expect(isValidItemType('activity')).toBe(true)
    expect(isValidItemType('meal')).toBe(true)
  })

  it('rejects unknown types', () => {
    expect(isValidItemType('sightseeing')).toBe(false)
  })
})

describe('isValidTripStatus', () => {
  it('accepts known statuses', () => {
    expect(isValidTripStatus('planning')).toBe(true)
  })

  it('rejects unknown statuses', () => {
    expect(isValidTripStatus('archived')).toBe(false)
  })
})

describe('validateTripFields', () => {
  const validTrip = {
    type: 'trip',
    format_version: '1.0',
    name: 'Test',
    slug: 'test',
    start_date: '2026-04-10',
    end_date: '2026-04-17',
    home_currency: 'USD',
    destinations: [{ name: 'Tokyo', lat: 35.67, lng: 139.65 }],
  }

  it('returns no errors for valid trip', () => {
    const result = validateTripFields(validTrip)
    expect(result.errors).toHaveLength(0)
  })

  it('returns error for missing required field', () => {
    const { name, ...missing } = validTrip
    const result = validateTripFields(missing)
    expect(result.errors.some((e) => e.field === 'name')).toBe(true)
  })

  it('returns error for invalid date', () => {
    const result = validateTripFields({ ...validTrip, start_date: 'nope' })
    expect(result.errors.some((e) => e.field === 'start_date')).toBe(true)
  })

  it('returns error for destination missing lat', () => {
    const result = validateTripFields({
      ...validTrip,
      destinations: [{ name: 'Tokyo' }],
    })
    expect(result.errors.some((e) => e.field.includes('destinations'))).toBe(
      true,
    )
  })

  it('returns warning for unknown format_version', () => {
    const result = validateTripFields({ ...validTrip, format_version: '2.0' })
    expect(result.warnings.some((w) => w.field === 'format_version')).toBe(true)
    expect(result.errors).toHaveLength(0)
  })
})

describe('validateDayFields', () => {
  const validDay = {
    type: 'day',
    format_version: '1.0',
    trip: 'test-trip',
    date: '2026-04-11',
    day_number: 2,
    items: [{ id: 'test-a1b2', type: 'activity', name: 'Test' }],
  }

  it('returns no errors for valid day', () => {
    const result = validateDayFields(validDay)
    expect(result.errors).toHaveLength(0)
  })

  it('returns error for missing items', () => {
    const { items, ...missing } = validDay
    const result = validateDayFields(missing)
    expect(result.errors.some((e) => e.field === 'items')).toBe(true)
  })

  it('returns error for invalid item type', () => {
    const result = validateDayFields({
      ...validDay,
      items: [{ id: 'x-a1b2', type: 'invalid', name: 'X' }],
    })
    expect(result.errors.some((e) => e.field.includes('type'))).toBe(true)
  })

  it('returns warning for invalid time_start', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        { id: 'x-a1b2', type: 'activity', name: 'X', time_start: 'noon' },
      ],
    })
    expect(result.warnings.some((w) => w.field.includes('time_start'))).toBe(
      true,
    )
  })

  it('returns warning for duplicate item IDs', () => {
    const result = validateDayFields({
      ...validDay,
      items: [
        { id: 'same-a1b2', type: 'activity', name: 'A' },
        { id: 'same-a1b2', type: 'meal', name: 'B' },
      ],
    })
    expect(result.warnings.some((w) => w.message.includes('Duplicate'))).toBe(
      true,
    )
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/validation/validate.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement validate.ts**

```typescript
// src/lib/trkip-format/validation/validate.ts
import type { ValidationIssue, ValidationResult } from '../types/common'
import { FORMAT_VERSION, ITEM_TYPES, TRIP_STATUSES } from '../constants'

function issue(
  field: string,
  message: string,
  value?: unknown,
): ValidationIssue {
  return value !== undefined ? { field, message, value } : { field, message }
}

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false
  const d = new Date(value + 'T00:00:00Z')
  return !isNaN(d.getTime()) && d.toISOString().startsWith(value)
}

export function isValidTime(value: string): boolean {
  return TIME_RE.test(value)
}

export function isValidItemType(
  value: string,
): value is (typeof ITEM_TYPES)[number] {
  return (ITEM_TYPES as readonly string[]).includes(value)
}

export function isValidTripStatus(
  value: string,
): value is (typeof TRIP_STATUSES)[number] {
  return (TRIP_STATUSES as readonly string[]).includes(value)
}

export function validateTripFields(
  data: Record<string, unknown>,
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // type
  if (data.type !== 'trip') {
    errors.push(issue('type', 'type must be "trip"', data.type))
  }

  // format_version
  if (!data.format_version) {
    errors.push(issue('format_version', 'format_version is required'))
  } else if (data.format_version !== FORMAT_VERSION) {
    warnings.push(
      issue(
        'format_version',
        `Unknown format_version "${data.format_version}", parsing with best effort`,
        data.format_version,
      ),
    )
  }

  // required string fields
  for (const field of ['name', 'slug', 'home_currency'] as const) {
    if (
      typeof data[field] !== 'string' ||
      (data[field] as string).length === 0
    ) {
      errors.push(issue(field, `${field} is required`))
    }
  }

  // dates
  for (const field of ['start_date', 'end_date'] as const) {
    if (typeof data[field] !== 'string') {
      errors.push(issue(field, `${field} is required`))
    } else if (!isValidDate(data[field] as string)) {
      errors.push(
        issue(field, `${field} must be a valid YYYY-MM-DD date`, data[field]),
      )
    }
  }

  // destinations
  if (!Array.isArray(data.destinations)) {
    errors.push(
      issue('destinations', 'destinations must be an array', data.destinations),
    )
  } else {
    ;(data.destinations as unknown[]).forEach((dest, i) => {
      const d = dest as Record<string, unknown>
      if (typeof d?.name !== 'string') {
        errors.push(
          issue(`destinations[${i}].name`, 'Destination name is required'),
        )
      }
      if (typeof d?.lat !== 'number') {
        errors.push(
          issue(`destinations[${i}].lat`, 'Destination lat is required'),
        )
      }
      if (typeof d?.lng !== 'number') {
        errors.push(
          issue(`destinations[${i}].lng`, 'Destination lng is required'),
        )
      }
    })
  }

  // optional status
  if (data.status !== undefined && !isValidTripStatus(data.status as string)) {
    warnings.push(
      issue('status', `Unknown trip status "${data.status}"`, data.status),
    )
  }

  return { errors, warnings }
}

export function validateDayFields(
  data: Record<string, unknown>,
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // type
  if (data.type !== 'day') {
    errors.push(issue('type', 'type must be "day"', data.type))
  }

  // format_version
  if (!data.format_version) {
    errors.push(issue('format_version', 'format_version is required'))
  } else if (data.format_version !== FORMAT_VERSION) {
    warnings.push(
      issue(
        'format_version',
        `Unknown format_version "${data.format_version}", parsing with best effort`,
        data.format_version,
      ),
    )
  }

  // required fields
  if (typeof data.trip !== 'string' || (data.trip as string).length === 0) {
    errors.push(issue('trip', 'trip slug is required'))
  }

  if (typeof data.date !== 'string') {
    errors.push(issue('date', 'date is required'))
  } else if (!isValidDate(data.date as string)) {
    errors.push(
      issue('date', 'date must be a valid YYYY-MM-DD date', data.date),
    )
  }

  if (typeof data.day_number !== 'number') {
    errors.push(issue('day_number', 'day_number is required'))
  }

  // items
  if (!Array.isArray(data.items)) {
    errors.push(issue('items', 'items must be an array', data.items))
  } else {
    const seenIds = new Set<string>()
    ;(data.items as unknown[]).forEach((item, i) => {
      const it = item as Record<string, unknown>
      if (typeof it?.id !== 'string') {
        errors.push(issue(`items[${i}].id`, 'Item id is required'))
      } else {
        if (seenIds.has(it.id as string)) {
          warnings.push(
            issue(`items[${i}].id`, `Duplicate item ID "${it.id}"`, it.id),
          )
        }
        seenIds.add(it.id as string)
      }

      if (typeof it?.type !== 'string') {
        errors.push(issue(`items[${i}].type`, 'Item type is required'))
      } else if (!isValidItemType(it.type as string)) {
        errors.push(
          issue(`items[${i}].type`, `Invalid item type "${it.type}"`, it.type),
        )
      }

      if (typeof it?.name !== 'string') {
        errors.push(issue(`items[${i}].name`, 'Item name is required'))
      }

      // warnings for optional fields
      if (
        it?.time_start !== undefined &&
        !isValidTime(it.time_start as string)
      ) {
        warnings.push(
          issue(
            `items[${i}].time_start`,
            `Invalid time format "${it.time_start}"`,
            it.time_start,
          ),
        )
      }
      if (it?.time_end !== undefined && !isValidTime(it.time_end as string)) {
        warnings.push(
          issue(
            `items[${i}].time_end`,
            `Invalid time format "${it.time_end}"`,
            it.time_end,
          ),
        )
      }
    })
  }

  return { errors, warnings }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/validation/validate.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/validation/ tests/unit/lib/trkip-format/validation/
git commit -m "feat(trkip-format): implement two-tier validation rules"
```

---

### Task 4: Implement frontmatter parser

**Files:**

- Create: `src/lib/trkip-format/parser/frontmatter.ts`
- Create: `tests/unit/lib/trkip-format/parser/frontmatter.test.ts`

- [ ] **Step 1: Write frontmatter parser tests**

```typescript
// tests/unit/lib/trkip-format/parser/frontmatter.test.ts
import { describe, it, expect } from 'vitest'
import { parseFrontmatter } from '@/lib/trkip-format/parser/frontmatter'

describe('parseFrontmatter', () => {
  it('extracts YAML frontmatter and markdown body', () => {
    const input = `---
type: trip
name: Test
---

Some notes here.`

    const result = parseFrontmatter(input)
    expect(result.data).toEqual({ type: 'trip', name: 'Test' })
    expect(result.body).toBe('\nSome notes here.')
  })

  it('handles file with no body', () => {
    const input = `---
type: day
---`

    const result = parseFrontmatter(input)
    expect(result.data).toEqual({ type: 'day' })
    expect(result.body).toBe('')
  })

  it('handles file with empty frontmatter', () => {
    const input = `---
---
Body only.`

    const result = parseFrontmatter(input)
    expect(result.data).toEqual({})
    expect(result.body).toBe('Body only.')
  })

  it('returns error for missing opening delimiter', () => {
    const result = parseFrontmatter('no frontmatter here')
    expect(result.error).toBeDefined()
    expect(result.data).toBeNull()
  })

  it('returns error for missing closing delimiter', () => {
    const result = parseFrontmatter('---\ntype: trip\nno closing')
    expect(result.error).toBeDefined()
    expect(result.data).toBeNull()
  })

  it('preserves unknown fields in YAML', () => {
    const input = `---
type: trip
custom_field: hello
nested:
  deep: value
---`

    const result = parseFrontmatter(input)
    expect(result.data?.custom_field).toBe('hello')
    expect((result.data?.nested as Record<string, unknown>)?.deep).toBe('value')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/frontmatter.test.ts
```

Expected: FAIL

- [ ] **Step 3: Implement frontmatter.ts**

```typescript
// src/lib/trkip-format/parser/frontmatter.ts
import { parse as parseYaml } from 'yaml'

export interface FrontmatterResult {
  data: Record<string, unknown> | null
  body: string
  error?: string
}

export function parseFrontmatter(raw: string): FrontmatterResult {
  const trimmed = raw.trimStart()

  if (!trimmed.startsWith('---')) {
    return {
      data: null,
      body: '',
      error: 'Missing opening frontmatter delimiter (---)',
    }
  }

  const closingIndex = trimmed.indexOf('\n---', 3)
  if (closingIndex === -1) {
    return {
      data: null,
      body: '',
      error: 'Missing closing frontmatter delimiter (---)',
    }
  }

  const yamlContent = trimmed.slice(4, closingIndex)
  const body = trimmed.slice(closingIndex + 4) // skip \n---

  let data: Record<string, unknown>
  try {
    data = (parseYaml(yamlContent) as Record<string, unknown>) ?? {}
  } catch (e) {
    return {
      data: null,
      body: '',
      error: `YAML parse error: ${(e as Error).message}`,
    }
  }

  return { data, body }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/frontmatter.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/parser/frontmatter.ts tests/unit/lib/trkip-format/parser/frontmatter.test.ts
git commit -m "feat(trkip-format): implement frontmatter parser"
```

---

### Task 5: Implement trip parser

**Files:**

- Create: `src/lib/trkip-format/parser/trip-parser.ts`
- Create: `tests/unit/lib/trkip-format/parser/trip-parser.test.ts`

- [ ] **Step 1: Write trip parser tests**

```typescript
// tests/unit/lib/trkip-format/parser/trip-parser.test.ts
import { describe, it, expect } from 'vitest'
import { parseTrip } from '@/lib/trkip-format/parser/trip-parser'

const VALID_TRIP = `---
type: trip
format_version: "1.0"
name: "Tokyo & Kyoto Spring 2026"
slug: tokyo-kyoto-spring-2026
start_date: 2026-04-10
end_date: 2026-04-17
home_currency: SGD
status: planning
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
    country: Japan
---

Packing notes here.`

describe('parseTrip', () => {
  it('parses a valid trip file', () => {
    const result = parseTrip(VALID_TRIP)
    expect(result.data).not.toBeNull()
    expect(result.data!.name).toBe('Tokyo & Kyoto Spring 2026')
    expect(result.data!.destinations).toHaveLength(1)
    expect(result.data!.destinations[0].lat).toBe(35.6762)
    expect(result.data!.body).toBe('\nPacking notes here.')
    expect(result.validation.errors).toHaveLength(0)
  })

  it('returns null data on missing required field', () => {
    const noName = VALID_TRIP.replace('name: "Tokyo & Kyoto Spring 2026"\n', '')
    const result = parseTrip(noName)
    expect(result.data).toBeNull()
    expect(result.validation.errors.length).toBeGreaterThan(0)
  })

  it('returns null data for wrong type', () => {
    const dayType = VALID_TRIP.replace('type: trip', 'type: day')
    const result = parseTrip(dayType)
    expect(result.data).toBeNull()
  })

  it('preserves unknown fields', () => {
    const withExtra = VALID_TRIP.replace(
      'status: planning',
      'status: planning\ncustom: hello',
    )
    const result = parseTrip(withExtra)
    expect(result.data).not.toBeNull()
    expect(result.data!.custom).toBe('hello')
    expect(result.validation.warnings.some((w) => w.field === 'custom')).toBe(
      true,
    )
  })

  it('warns on unknown format_version but still parses', () => {
    const v2 = VALID_TRIP.replace(
      'format_version: "1.0"',
      'format_version: "2.0"',
    )
    const result = parseTrip(v2)
    expect(result.data).not.toBeNull()
    expect(
      result.validation.warnings.some((w) => w.field === 'format_version'),
    ).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/trip-parser.test.ts
```

Expected: FAIL

- [ ] **Step 3: Implement trip-parser.ts**

```typescript
// src/lib/trkip-format/parser/trip-parser.ts
import type { Trip } from '../types/trip'
import type { ParseResult, ValidationIssue } from '../types/common'
import { parseFrontmatter } from './frontmatter'
import { validateTripFields } from '../validation/validate'

const KNOWN_TRIP_FIELDS = new Set([
  'type',
  'format_version',
  'name',
  'slug',
  'start_date',
  'end_date',
  'home_currency',
  'destinations',
  'status',
])

export function parseTrip(raw: string): ParseResult<Trip> {
  const fm = parseFrontmatter(raw)

  if (fm.error || fm.data === null) {
    return {
      data: null,
      validation: {
        errors: [
          {
            field: 'frontmatter',
            message: fm.error ?? 'Failed to parse frontmatter',
          },
        ],
        warnings: [],
      },
    }
  }

  const { errors, warnings } = validateTripFields(fm.data)

  // Detect unknown fields
  const unknownWarnings: ValidationIssue[] = Object.keys(fm.data)
    .filter((k) => !KNOWN_TRIP_FIELDS.has(k))
    .map((k) => ({
      field: k,
      message: `Unknown field "${k}" — preserved`,
      value: fm.data![k],
    }))

  const allWarnings = [...warnings, ...unknownWarnings]

  if (errors.length > 0) {
    return { data: null, validation: { errors, warnings: allWarnings } }
  }

  const trip: Trip = {
    ...fm.data,
    type: 'trip',
    format_version: fm.data.format_version as string,
    name: fm.data.name as string,
    slug: fm.data.slug as string,
    start_date: fm.data.start_date as string,
    end_date: fm.data.end_date as string,
    home_currency: fm.data.home_currency as string,
    destinations: fm.data.destinations as Trip['destinations'],
    body: fm.body,
  }

  return { data: trip, validation: { errors: [], warnings: allWarnings } }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/trip-parser.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/parser/trip-parser.ts tests/unit/lib/trkip-format/parser/trip-parser.test.ts
git commit -m "feat(trkip-format): implement trip file parser with validation"
```

---

### Task 6: Implement day parser

**Files:**

- Create: `src/lib/trkip-format/parser/day-parser.ts`
- Create: `tests/unit/lib/trkip-format/parser/day-parser.test.ts`

- [ ] **Step 1: Write day parser tests**

```typescript
// tests/unit/lib/trkip-format/parser/day-parser.test.ts
import { describe, it, expect } from 'vitest'
import { parseDay } from '@/lib/trkip-format/parser/day-parser'

const VALID_DAY = `---
type: day
format_version: "1.0"
trip: tokyo-kyoto-spring-2026
date: 2026-04-11
day_number: 2
title: "Shibuya & Harajuku"
cities:
  - Tokyo
items:
  - id: meiji-shrine-a7k2
    type: activity
    name: Meiji Shrine
    time_start: "09:00"
    time_end: "10:30"
    duration: 90
    location:
      name: Meiji Jingu
      lat: 35.6764
      lng: 139.6993
    cost:
      amount: 0
      currency: JPY
    category: temple
    booked: false
---

Visit early morning.`

describe('parseDay', () => {
  it('parses a valid day file', () => {
    const result = parseDay(VALID_DAY)
    expect(result.data).not.toBeNull()
    expect(result.data!.day_number).toBe(2)
    expect(result.data!.items).toHaveLength(1)
    expect(result.data!.items[0].id).toBe('meiji-shrine-a7k2')
    expect(result.data!.items[0].cost!.amount).toBe(0)
    expect(result.data!.body).toBe('\nVisit early morning.')
    expect(result.validation.errors).toHaveLength(0)
  })

  it('returns null data on missing items', () => {
    const noItems = VALID_DAY.replace(/items:[\s\S]*?(?=---)/, '')
    const result = parseDay(noItems)
    expect(result.data).toBeNull()
  })

  it('returns null data for wrong type', () => {
    const tripType = VALID_DAY.replace('type: day', 'type: trip')
    const result = parseDay(tripType)
    expect(result.data).toBeNull()
  })

  it('returns error for invalid item type', () => {
    const bad = VALID_DAY.replace('type: activity', 'type: sightseeing')
    const result = parseDay(bad)
    expect(result.data).toBeNull()
    expect(result.validation.errors.some((e) => e.field.includes('type'))).toBe(
      true,
    )
  })

  it('preserves optional fields on items', () => {
    const result = parseDay(VALID_DAY)
    const item = result.data!.items[0]
    expect(item.location?.name).toBe('Meiji Jingu')
    expect(item.duration).toBe(90)
    expect(item.booked).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/day-parser.test.ts
```

Expected: FAIL

- [ ] **Step 3: Implement day-parser.ts**

```typescript
// src/lib/trkip-format/parser/day-parser.ts
import type { Day } from '../types/day'
import type { ParseResult, ValidationIssue } from '../types/common'
import { parseFrontmatter } from './frontmatter'
import { validateDayFields } from '../validation/validate'

const KNOWN_DAY_FIELDS = new Set([
  'type',
  'format_version',
  'trip',
  'date',
  'day_number',
  'items',
  'title',
  'cities',
])

export function parseDay(raw: string): ParseResult<Day> {
  const fm = parseFrontmatter(raw)

  if (fm.error || fm.data === null) {
    return {
      data: null,
      validation: {
        errors: [
          {
            field: 'frontmatter',
            message: fm.error ?? 'Failed to parse frontmatter',
          },
        ],
        warnings: [],
      },
    }
  }

  const { errors, warnings } = validateDayFields(fm.data)

  const unknownWarnings: ValidationIssue[] = Object.keys(fm.data)
    .filter((k) => !KNOWN_DAY_FIELDS.has(k))
    .map((k) => ({
      field: k,
      message: `Unknown field "${k}" — preserved`,
      value: fm.data![k],
    }))

  const allWarnings = [...warnings, ...unknownWarnings]

  if (errors.length > 0) {
    return { data: null, validation: { errors, warnings: allWarnings } }
  }

  const day: Day = {
    ...fm.data,
    type: 'day',
    format_version: fm.data.format_version as string,
    trip: fm.data.trip as string,
    date: fm.data.date as string,
    day_number: fm.data.day_number as number,
    items: fm.data.items as Day['items'],
    body: fm.body,
  }

  return { data: day, validation: { errors: [], warnings: allWarnings } }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/day-parser.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/parser/day-parser.ts tests/unit/lib/trkip-format/parser/day-parser.test.ts
git commit -m "feat(trkip-format): implement day file parser with validation"
```

---

### Task 7: Implement folder parser

**Files:**

- Create: `src/lib/trkip-format/parser/folder-parser.ts`
- Create: `tests/unit/lib/trkip-format/parser/folder-parser.test.ts`

- [ ] **Step 1: Write folder parser tests**

```typescript
// tests/unit/lib/trkip-format/parser/folder-parser.test.ts
import { describe, it, expect } from 'vitest'
import { parseFolder } from '@/lib/trkip-format/parser/folder-parser'

const TRIP_CONTENT = `---
type: trip
format_version: "1.0"
name: Test Trip
slug: test-trip
start_date: 2026-04-10
end_date: 2026-04-12
home_currency: USD
destinations:
  - name: Tokyo
    lat: 35.67
    lng: 139.65
---`

const DAY1_CONTENT = `---
type: day
format_version: "1.0"
trip: test-trip
date: 2026-04-10
day_number: 1
items:
  - id: arrive-a1b2
    type: transport
    name: Arrive
---`

const DAY2_CONTENT = `---
type: day
format_version: "1.0"
trip: test-trip
date: 2026-04-11
day_number: 2
items:
  - id: explore-c3d4
    type: activity
    name: Explore
---`

describe('parseFolder', () => {
  it('parses a folder with trip and day files', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', DAY1_CONTENT],
      ['day-2.trkip', DAY2_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).not.toBeNull()
    expect(result.data!.trip.name).toBe('Test Trip')
    expect(result.data!.days).toHaveLength(2)
    expect(result.data!.days[0].day_number).toBe(1)
    expect(result.data!.days[1].day_number).toBe(2)
  })

  it('sorts days by date', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-2.trkip', DAY2_CONTENT],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data!.days[0].date).toBe('2026-04-10')
    expect(result.data!.days[1].date).toBe('2026-04-11')
  })

  it('returns error when no trip file found', () => {
    const files = new Map([['day-1.trkip', DAY1_CONTENT]])
    const result = parseFolder(files)
    expect(result.data).toBeNull()
    expect(
      result.validation.errors.some((e) => e.message.includes('trip')),
    ).toBe(true)
  })

  it('collects errors from individual files', () => {
    const badDay = `---
type: day
format_version: "1.0"
trip: test-trip
date: bad-date
day_number: 1
items: []
---`
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['day-1.trkip', badDay],
    ])

    const result = parseFolder(files)
    expect(result.data).toBeNull()
    expect(result.validation.errors.length).toBeGreaterThan(0)
  })

  it('ignores non-.trkip files', () => {
    const files = new Map([
      ['trip.trkip', TRIP_CONTENT],
      ['notes.md', '# Notes'],
      ['day-1.trkip', DAY1_CONTENT],
    ])

    const result = parseFolder(files)
    expect(result.data).not.toBeNull()
    expect(result.data!.days).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/folder-parser.test.ts
```

Expected: FAIL

- [ ] **Step 3: Implement folder-parser.ts**

```typescript
// src/lib/trkip-format/parser/folder-parser.ts
import type { ParseResult, TripFolder, ValidationIssue } from '../types/common'
import { parseFrontmatter } from './frontmatter'
import { parseTrip } from './trip-parser'
import { parseDay } from './day-parser'

export function parseFolder(
  files: Map<string, string>,
): ParseResult<TripFolder> {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // Filter to .trkip files only
  const trkipFiles = new Map(
    [...files.entries()].filter(([name]) => name.endsWith('.trkip')),
  )

  // Find and parse trip file
  let tripResult: ReturnType<typeof parseTrip> | null = null
  const dayResults: ReturnType<typeof parseDay>[] = []

  for (const [filename, content] of trkipFiles) {
    // Quick check: peek at type field to route parsing
    // Parse the file to determine type from frontmatter (not string search)
    const peek = parseFrontmatter(content)
    if (peek.data?.type === 'trip') {
      tripResult = parseTrip(content)
      errors.push(
        ...tripResult.validation.errors.map((e) => ({
          ...e,
          field: `${filename}:${e.field}`,
        })),
      )
      warnings.push(
        ...tripResult.validation.warnings.map((w) => ({
          ...w,
          field: `${filename}:${w.field}`,
        })),
      )
    } else {
      const dayResult = parseDay(content)
      errors.push(
        ...dayResult.validation.errors.map((e) => ({
          ...e,
          field: `${filename}:${e.field}`,
        })),
      )
      warnings.push(
        ...dayResult.validation.warnings.map((w) => ({
          ...w,
          field: `${filename}:${w.field}`,
        })),
      )
      dayResults.push(dayResult)
    }
  }

  if (tripResult === null || tripResult.data === null) {
    if (tripResult === null) {
      errors.push({ field: 'folder', message: 'No trip file found in folder' })
    }
    return { data: null, validation: { errors, warnings } }
  }

  // Check if any day failed
  const failedDays = dayResults.some((d) => d.data === null)
  if (failedDays) {
    return { data: null, validation: { errors, warnings } }
  }

  const days = dayResults
    .map((d) => d.data!)
    .sort((a, b) => a.date.localeCompare(b.date))

  return {
    data: { trip: tripResult.data, days },
    validation: { errors, warnings },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/parser/folder-parser.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/parser/folder-parser.ts tests/unit/lib/trkip-format/parser/folder-parser.test.ts
git commit -m "feat(trkip-format): implement folder parser"
```

---

### Task 8: Implement trip serializer

**Files:**

- Create: `src/lib/trkip-format/serializer/trip-serializer.ts`
- Create: `tests/unit/lib/trkip-format/serializer/trip-serializer.test.ts`

- [ ] **Step 1: Write trip serializer tests**

```typescript
// tests/unit/lib/trkip-format/serializer/trip-serializer.test.ts
import { describe, it, expect } from 'vitest'
import { serializeTrip } from '@/lib/trkip-format/serializer/trip-serializer'
import type { Trip } from '@/lib/trkip-format/types'

const trip: Trip = {
  type: 'trip',
  format_version: '1.0',
  name: 'Tokyo Trip',
  slug: 'tokyo-trip',
  start_date: '2026-04-10',
  end_date: '2026-04-12',
  home_currency: 'SGD',
  status: 'planning',
  destinations: [
    { name: 'Tokyo', lat: 35.6762, lng: 139.6503, country: 'Japan' },
  ],
  body: '\nPacking notes.',
}

describe('serializeTrip', () => {
  it('produces valid frontmatter + body', () => {
    const output = serializeTrip(trip)
    expect(output).toMatch(/^---\n/)
    expect(output).toContain('type: trip')
    expect(output).toContain('name: Tokyo Trip')
    expect(output).toContain('Packing notes.')
  })

  it('includes destinations as YAML list', () => {
    const output = serializeTrip(trip)
    expect(output).toContain('- name: Tokyo')
    expect(output).toContain('lat: 35.6762')
  })

  it('omits body section when body is empty', () => {
    const noBody = { ...trip, body: '' }
    const output = serializeTrip(noBody)
    expect(output).toMatch(/---\n$/)
  })

  it('preserves unknown fields in output', () => {
    const extended = { ...trip, custom_field: 'hello' }
    const output = serializeTrip(extended)
    expect(output).toContain('custom_field: hello')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/serializer/trip-serializer.test.ts
```

Expected: FAIL

- [ ] **Step 3: Implement trip-serializer.ts**

```typescript
// src/lib/trkip-format/serializer/trip-serializer.ts
import { stringify } from 'yaml'
import type { Trip } from '../types/trip'

export function serializeTrip(trip: Trip): string {
  const { body, ...frontmatterData } = trip
  const yamlStr = stringify(frontmatterData, { lineWidth: 0 })
  const result = `---\n${yamlStr}---`

  if (body) {
    return result + body
  }
  return result + '\n'
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/serializer/trip-serializer.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/serializer/trip-serializer.ts tests/unit/lib/trkip-format/serializer/trip-serializer.test.ts
git commit -m "feat(trkip-format): implement trip serializer"
```

---

### Task 9: Implement day serializer

**Files:**

- Create: `src/lib/trkip-format/serializer/day-serializer.ts`
- Create: `tests/unit/lib/trkip-format/serializer/day-serializer.test.ts`

- [ ] **Step 1: Write day serializer tests**

```typescript
// tests/unit/lib/trkip-format/serializer/day-serializer.test.ts
import { describe, it, expect } from 'vitest'
import { serializeDay } from '@/lib/trkip-format/serializer/day-serializer'
import type { Day } from '@/lib/trkip-format/types'

const day: Day = {
  type: 'day',
  format_version: '1.0',
  trip: 'tokyo-trip',
  date: '2026-04-11',
  day_number: 2,
  title: 'Shibuya Day',
  cities: ['Tokyo'],
  items: [
    {
      id: 'shrine-a7k2',
      type: 'activity',
      name: 'Meiji Shrine',
      time_start: '09:00',
      cost: { amount: 0, currency: 'JPY' },
    },
  ],
  body: '\nNotes about the day.',
}

describe('serializeDay', () => {
  it('produces valid frontmatter + body', () => {
    const output = serializeDay(day)
    expect(output).toMatch(/^---\n/)
    expect(output).toContain('type: day')
    expect(output).toContain('day_number: 2')
    expect(output).toContain('Notes about the day.')
  })

  it('includes items as YAML list', () => {
    const output = serializeDay(day)
    expect(output).toContain('- id: shrine-a7k2')
    expect(output).toContain('name: Meiji Shrine')
  })

  it('omits body when empty', () => {
    const noBody = { ...day, body: '' }
    const output = serializeDay(noBody)
    expect(output).toMatch(/---\n$/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/serializer/day-serializer.test.ts
```

Expected: FAIL

- [ ] **Step 3: Implement day-serializer.ts**

```typescript
// src/lib/trkip-format/serializer/day-serializer.ts
import { stringify } from 'yaml'
import type { Day } from '../types/day'

export function serializeDay(day: Day): string {
  const { body, ...frontmatterData } = day
  const yamlStr = stringify(frontmatterData, { lineWidth: 0 })
  const result = `---\n${yamlStr}---`

  if (body) {
    return result + body
  }
  return result + '\n'
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/serializer/day-serializer.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/serializer/day-serializer.ts tests/unit/lib/trkip-format/serializer/day-serializer.test.ts
git commit -m "feat(trkip-format): implement day serializer"
```

---

### Task 10: Implement folder serializer

**Files:**

- Create: `src/lib/trkip-format/serializer/folder-serializer.ts`
- Create: `tests/unit/lib/trkip-format/serializer/folder-serializer.test.ts`

- [ ] **Step 1: Write folder serializer tests**

```typescript
// tests/unit/lib/trkip-format/serializer/folder-serializer.test.ts
import { describe, it, expect } from 'vitest'
import { serializeFolder } from '@/lib/trkip-format/serializer/folder-serializer'
import type { TripFolder } from '@/lib/trkip-format/types'

const folder: TripFolder = {
  trip: {
    type: 'trip',
    format_version: '1.0',
    name: 'Test',
    slug: 'test',
    start_date: '2026-04-10',
    end_date: '2026-04-11',
    home_currency: 'USD',
    destinations: [{ name: 'A', lat: 1, lng: 2 }],
    body: '',
  },
  days: [
    {
      type: 'day',
      format_version: '1.0',
      trip: 'test',
      date: '2026-04-10',
      day_number: 1,
      items: [{ id: 'x-a1b2', type: 'activity', name: 'X' }],
      body: '',
    },
    {
      type: 'day',
      format_version: '1.0',
      trip: 'test',
      date: '2026-04-11',
      day_number: 2,
      items: [{ id: 'y-c3d4', type: 'meal', name: 'Y' }],
      body: '',
    },
  ],
}

describe('serializeFolder', () => {
  it('produces a map with trip.trkip and day files', () => {
    const result = serializeFolder(folder)
    expect(result.has('trip.trkip')).toBe(true)
    expect(result.has('day-1.trkip')).toBe(true)
    expect(result.has('day-2.trkip')).toBe(true)
    expect(result.size).toBe(3)
  })

  it('names day files by day_number', () => {
    const result = serializeFolder(folder)
    const day1Content = result.get('day-1.trkip')!
    expect(day1Content).toContain('day_number: 1')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/serializer/folder-serializer.test.ts
```

Expected: FAIL

- [ ] **Step 3: Implement folder-serializer.ts**

```typescript
// src/lib/trkip-format/serializer/folder-serializer.ts
import type { TripFolder } from '../types/common'
import { serializeTrip } from './trip-serializer'
import { serializeDay } from './day-serializer'

export function serializeFolder(folder: TripFolder): Map<string, string> {
  const files = new Map<string, string>()

  files.set('trip.trkip', serializeTrip(folder.trip))

  for (const day of folder.days) {
    files.set(`day-${day.day_number}.trkip`, serializeDay(day))
  }

  return files
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/serializer/folder-serializer.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/trkip-format/serializer/folder-serializer.ts tests/unit/lib/trkip-format/serializer/folder-serializer.test.ts
git commit -m "feat(trkip-format): implement folder serializer"
```

---

### Task 11: Public API and roundtrip tests

**Files:**

- Create: `src/lib/trkip-format/index.ts`
- Create: `tests/unit/lib/trkip-format/roundtrip.test.ts`

- [ ] **Step 1: Write roundtrip test**

```typescript
// tests/unit/lib/trkip-format/roundtrip.test.ts
import { describe, it, expect } from 'vitest'
import {
  parseTrip,
  serializeTrip,
  parseDay,
  serializeDay,
  parseFolder,
  serializeFolder,
} from '@/lib/trkip-format'

const TRIP_RAW = `---
type: trip
format_version: "1.0"
name: Roundtrip Test
slug: roundtrip-test
start_date: 2026-04-10
end_date: 2026-04-11
home_currency: SGD
destinations:
  - name: Tokyo
    lat: 35.67
    lng: 139.65
---

Some trip notes.`

const DAY_RAW = `---
type: day
format_version: "1.0"
trip: roundtrip-test
date: 2026-04-10
day_number: 1
items:
  - id: test-a1b2
    type: activity
    name: Test Activity
    time_start: "09:00"
    cost:
      amount: 500
      currency: USD
---

Day notes.`

describe('roundtrip', () => {
  it('trip: parse → serialize → parse yields same data', () => {
    const first = parseTrip(TRIP_RAW)
    expect(first.data).not.toBeNull()

    const serialized = serializeTrip(first.data!)
    const second = parseTrip(serialized)

    expect(second.data!.name).toBe(first.data!.name)
    expect(second.data!.slug).toBe(first.data!.slug)
    expect(second.data!.destinations).toEqual(first.data!.destinations)
    expect(second.data!.body).toBe(first.data!.body)
  })

  it('day: parse → serialize → parse yields same data', () => {
    const first = parseDay(DAY_RAW)
    expect(first.data).not.toBeNull()

    const serialized = serializeDay(first.data!)
    const second = parseDay(serialized)

    expect(second.data!.items).toEqual(first.data!.items)
    expect(second.data!.body).toBe(first.data!.body)
  })

  it('folder: parse → serialize → parse yields same data', () => {
    const files = new Map([
      ['trip.trkip', TRIP_RAW],
      ['day-1.trkip', DAY_RAW],
    ])

    const first = parseFolder(files)
    expect(first.data).not.toBeNull()

    const serialized = serializeFolder(first.data!)
    const second = parseFolder(serialized)

    expect(second.data!.trip.name).toBe(first.data!.trip.name)
    expect(second.data!.days).toHaveLength(first.data!.days.length)
    expect(second.data!.days[0].items).toEqual(first.data!.days[0].items)
  })

  it('unknown fields survive roundtrip', () => {
    const withExtra = TRIP_RAW.replace(
      'home_currency: SGD',
      'home_currency: SGD\ncustom_field: preserved',
    )
    const first = parseTrip(withExtra)
    const serialized = serializeTrip(first.data!)
    const second = parseTrip(serialized)

    expect(second.data!.custom_field).toBe('preserved')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run tests/unit/lib/trkip-format/roundtrip.test.ts
```

Expected: FAIL — index module not found

- [ ] **Step 3: Create public API index.ts**

```typescript
// src/lib/trkip-format/index.ts
export type {
  Trip,
  Destination,
  TripStatus,
  Day,
  Item,
  ItemType,
  Location,
  Cost,
  ParseResult,
  ValidationResult,
  ValidationIssue,
  TripFolder,
} from './types'

export {
  FORMAT_VERSION,
  ITEM_TYPES,
  TRIP_STATUSES,
  COMMON_CATEGORIES,
} from './constants'

export { slugify, generateItemId, generateTripSlug } from './ids/generate-id'

export { parseTrip } from './parser/trip-parser'
export { parseDay } from './parser/day-parser'
export { parseFolder } from './parser/folder-parser'

export { serializeTrip } from './serializer/trip-serializer'
export { serializeDay } from './serializer/day-serializer'
export { serializeFolder } from './serializer/folder-serializer'
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run tests/unit/lib/trkip-format/roundtrip.test.ts
```

Expected: PASS

- [ ] **Step 5: Run all trkip-format tests**

```bash
npx vitest run tests/unit/lib/trkip-format/
```

Expected: All PASS

- [ ] **Step 6: Run full test suite to check nothing is broken**

```bash
npm test
```

Expected: All PASS

- [ ] **Step 7: Commit**

```bash
git add src/lib/trkip-format/index.ts tests/unit/lib/trkip-format/roundtrip.test.ts
git commit -m "feat(trkip-format): add public API and roundtrip tests"
```

---

### Task 12: Lint, type-check, final verification

**Files:**

- None new — verification only

- [ ] **Step 1: Run lint**

```bash
npm run lint
```

Expected: No errors. Fix any issues.

- [ ] **Step 2: Run type-check**

```bash
npm run type-check
```

Expected: No errors. Fix any issues.

- [ ] **Step 3: Run full test suite with coverage**

```bash
npx vitest run --coverage
```

Expected: All tests pass, trkip-format library files at 80%+ coverage.

- [ ] **Step 4: Fix any issues and commit**

```bash
git add -A
git commit -m "chore(trkip-format): fix lint and type-check issues"
```

(Skip this step if no issues found.)
