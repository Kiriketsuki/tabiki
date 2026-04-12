# Feature: F1.7 Validation Engine

## Overview

**User Story**: As a trip planner importing `.trkip` files, I want structured validation feedback with clear error codes and severity levels so that I know exactly what to fix before import proceeds.

**Problem**: The current `validate.ts` performs inline field checks but lacks error codes, severity classification, file-level context, and cross-file (folder) validation. Import cannot give users actionable, machine-readable feedback.

**Out of Scope**:

- UI for displaying validation results (separate feature)
- Auto-fix or auto-correction of invalid files
- Schema evolution / migration between format versions
- Validation of markdown body content

---

## Success Condition

> This feature is complete when every `.trkip` error and warning rule from the spec has a dedicated rule object, a dedicated test, and the orchestrator returns a structured `ValidationResult` with codes, severity, field paths, and file paths.

---

## Open Questions

| #   | Question                                                                                                                                          | Raised By     | Resolved |
| :-- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :------------ | :------- |
| 1   | `INVALID_YAML` is a parser-level concern — validator receives parsed data. Handle as a pre-check in the orchestrator that catches parse failures. | Brainstorming | [x]      |

---

## Scope

### Must-Have

- **Unified `ValidationIssue` type**: `code`, `message`, `severity`, optional `field` (dot-path), `file`, `value` — single type used by all consumers
- **Rule object interface**: `ValidationRule<T>` with co-located `code`, `severity`, and `check()` function
- **Trip rules** (`trip-rules.ts`): `MISSING_TYPE`, `INVALID_TYPE`, `MISSING_VERSION`, `INVALID_DATE` (start_date, end_date), `TAGS_PRESENT` (warning)
- **Day rules** (`day-rules.ts`): `MISSING_TYPE`, `INVALID_TYPE`, `MISSING_VERSION`, `MISSING_DATE`, `INVALID_DATE`, `DUPLICATE_ID`
- **Item rules** (`item-rules.ts`): `MISSING_NAME`, `MISSING_ITEM_TYPE`, `INVALID_ITEM_TYPE`, `MISSING_COORDS` (warning), `ZERO_COORDS` (warning), `MISSING_COST` (warning), `UNKNOWN_CATEGORY` (warning), `TIME_DURATION` (warning)
- **Folder rules** (`folder-rules.ts`): `DATE_GAP` (warning), `DAY_COUNT` (warning), `MISSING_TRIP` (warning), `ORPHAN_DAY` (warning), `DAY_NUM_MISMATCH` (warning)
- **Orchestrator** (`validate.ts`): three public functions — `validateTrip(trip)`, `validateDay(day)`, `validateFolder(trip, days)`
- **Folder gating**: folder rules only run when file-level validation produces zero errors
- **Delete old `validate.ts`**: replace entirely with the new rule-based architecture
- **Test coverage**: every rule has a dedicated test case (21 rules = 21+ tests)

### Should-Have

- Parameterised test suites (scenario outlines) for rules with multiple trigger conditions (e.g., `INVALID_DATE` across multiple date fields)

### Nice-to-Have

- Exported rule registry for programmatic enumeration of all codes and their severities

---

## Technical Plan

**Affected Components**:

- `src/lib/trkip-format/types/common.ts` — update `ValidationIssue`
- `src/lib/trkip-format/validation/validate.ts` — delete and replace with orchestrator
- `src/lib/trkip-format/validator/` — new directory with rule files
- `src/lib/trkip-format/index.ts` — update exports
- Any existing consumers of `ValidationIssue` or `validateTripFields`/`validateDayFields`

**New Files**:

```
src/lib/trkip-format/validator/
  types.ts                  — ValidationRule<T> interface
  utils.ts                  — isValidDate, isValidTime, isValidItemType (moved from old validate.ts)
  rules/trip-rules.ts       — ValidationRule<Trip>[]
  rules/day-rules.ts        — ValidationRule<Day>[]
  rules/item-rules.ts       — ValidationRule<Item>[]
  rules/folder-rules.ts     — ValidationRule<{ trip: Trip; days: Day[] }>[]
  validate.ts               — orchestrator: validateTrip(), validateDay(), validateFolder()
```

**Type Changes**:

```typescript
// common.ts — updated ValidationIssue
interface ValidationIssue {
  readonly code: string
  readonly message: string
  readonly severity: 'error' | 'warning'
  readonly field?: string // dot-path, e.g. 'items[0].cost.amount'
  readonly file?: string // filename, e.g. 'day-1.trkip'
  readonly value?: unknown
}

// validator/types.ts — new
interface ValidationRule<T> {
  readonly code: string
  readonly severity: 'error' | 'warning'
  readonly check: (data: T) => ValidationIssue | ValidationIssue[] | null
}
```

**Data Model Changes**: None (validation is stateless, no persistence).

**Dependencies**: F1.1 types (`Trip`, `Day`, `Item`, `Location`, `Cost`) and constants (`FORMAT_VERSION`, `ITEM_TYPES`, `COMMON_CATEGORIES`, `COMMON_CURRENCIES`). No external libraries.

**Risks**:

| Risk                                                                     | Likelihood | Mitigation                                                    |
| :----------------------------------------------------------------------- | :--------- | :------------------------------------------------------------ |
| Existing consumers of old `validateTripFields`/`validateDayFields` break | Medium     | Search all imports before deleting; update callers in same PR |
| `ValidationIssue` shape change breaks parsers that construct issues      | Medium     | Update all issue construction sites when changing the type    |

---

## Acceptance Scenarios

```gherkin
Feature: F1.7 Validation Engine
  As a trip planner importing .trkip files
  I want structured validation feedback with error codes and severity
  So that I know exactly what to fix before import proceeds

  Background:
    Given a valid Trip object and valid Day objects as baseline

  Rule: Error rules block import

    Scenario: Missing required trip fields
      Given a trip object missing the "name" field
      When I call validateTrip with the trip
      Then the result contains an error with code "MISSING_TYPE" or appropriate code
      And the error includes the field path

    Scenario: Invalid date format
      Given a trip object with start_date "not-a-date"
      When I call validateTrip with the trip
      Then the result contains an error with code "INVALID_DATE"
      And the error field is "start_date"
      And the error value is "not-a-date"

    Scenario: Duplicate item IDs in a day
      Given a day object with two items sharing id "shrine-a7k2"
      When I call validateDay with the day
      Then the result contains an error with code "DUPLICATE_ID"
      And the error field matches "items[1].id"

    Scenario: Missing item name
      Given a day object with an item missing the "name" field
      When I call validateDay with the day
      Then the result contains an error with code "MISSING_NAME"

    Scenario: Invalid item type
      Given a day object with an item of type "invalid_type"
      When I call validateDay with the day
      Then the result contains an error with code "INVALID_ITEM_TYPE"
      And the error value is "invalid_type"

  Rule: Warning rules do not block import

    Scenario: Missing coordinates on a location
      Given a day with an item that has a location without lat/lng
      When I call validateDay with the day
      Then the result contains a warning with code "MISSING_COORDS"
      And the result errors array is empty

    Scenario: Coordinates at origin (0,0)
      Given a day with an item whose location has lat 0 and lng 0
      When I call validateDay with the day
      Then the result contains a warning with code "ZERO_COORDS"

    Scenario: Unknown category
      Given a day with an item whose category is "zorbing"
      When I call validateDay with the day
      Then the result contains a warning with code "UNKNOWN_CATEGORY"
      And the warning value is "zorbing"

    Scenario: Tags present on trip
      Given a trip object with a non-empty tags array
      When I call validateTrip with the trip
      Then the result contains a warning with code "TAGS_PRESENT"

  Rule: Folder validation is gated behind file-level validation

    Scenario: Folder with broken day skips folder rules
      Given a trip and a day with missing required fields
      When I call validateFolder with the trip and days
      Then the result contains file-level errors
      And the result does not contain any folder-level warning codes

    Scenario: Clean folder runs folder rules
      Given a valid trip and valid days with a date gap (days 1, 2, 4)
      When I call validateFolder with the trip and days
      Then the result contains a warning with code "DATE_GAP"
      And the result errors array is empty

  Rule: Folder-level cross-file validation

    Scenario: Orphan day file
      Given a trip with slug "tokyo-2026" and a day with trip slug "kyoto-2026"
      When I call validateFolder with the trip and days
      Then the result contains a warning with code "ORPHAN_DAY"
      And the warning file references the orphan day

    Scenario: Missing trip file
      Given a null trip and a list of days
      When I call validateFolder with the trip and days
      Then the result contains a warning with code "MISSING_TRIP"

    Scenario: Day number / date mismatch
      Given a trip starting 2026-07-15 and a day with date 2026-07-16 but day_number 1
      When I call validateFolder with the trip and days
      Then the result contains a warning with code "DAY_NUM_MISMATCH"

    Scenario: Day count mismatch
      Given a trip spanning 3 days but only 2 day files
      When I call validateFolder with the trip and days
      Then the result contains a warning with code "DAY_COUNT"

  Rule: Clean input produces clean output

    Scenario: Fully valid trip
      Given a trip with all required fields and valid values
      When I call validateTrip with the trip
      Then the result errors array is empty
      And the result warnings array is empty

    Scenario: Fully valid folder
      Given a valid trip and matching valid days with no gaps
      When I call validateFolder with the trip and days
      Then the result errors array is empty
      And the result warnings array is empty

  Rule: Every rule code is tested

    Scenario Outline: Rule <code> produces expected severity
      Given input crafted to trigger rule <code>
      When I run the appropriate validate function
      Then the result contains an issue with code <code> and severity <severity>

      Examples:
        | code              | severity |
        | MISSING_TYPE      | error    |
        | INVALID_TYPE      | error    |
        | MISSING_VERSION   | error    |
        | MISSING_DATE      | error    |
        | INVALID_DATE      | error    |
        | DUPLICATE_ID      | error    |
        | MISSING_NAME      | error    |
        | MISSING_ITEM_TYPE | error    |
        | INVALID_ITEM_TYPE | error    |
        | MISSING_COORDS    | warning  |
        | ZERO_COORDS       | warning  |
        | MISSING_COST      | warning  |
        | UNKNOWN_CATEGORY  | warning  |
        | DATE_GAP          | warning  |
        | DAY_COUNT         | warning  |
        | MISSING_TRIP      | warning  |
        | ORPHAN_DAY        | warning  |
        | TAGS_PRESENT      | warning  |
        | DAY_NUM_MISMATCH  | warning  |
        | TIME_DURATION     | warning  |
```

---

## Task Breakdown

| ID   | Task                                                                                                                              | Priority | Dependencies | Status  |
| :--- | :-------------------------------------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Update `ValidationIssue` in `common.ts` — add `code`, `severity`, `file?`; keep `field?`, `value?`                                | High     | None         | pending |
| T1.1 | Update all existing consumers of `ValidationIssue` to match new shape (parsers, old validate callers)                             | High     | T1           | pending |
| T2   | Create `validator/types.ts` (`ValidationRule<T>`) and `validator/utils.ts` (move `isValidDate`, `isValidTime`, `isValidItemType`) | High     | T1           | pending |
| T3   | Implement `rules/trip-rules.ts` — all trip-level error and warning rules                                                          | High     | T2           | pending |
| T4   | Implement `rules/item-rules.ts` — all item-level error and warning rules                                                          | High     | T2           | pending |
| T4.1 | Implement `rules/day-rules.ts` — day-level rules that iterate items and delegate to item rules                                    | High     | T4           | pending |
| T5   | Implement `rules/folder-rules.ts` — cross-file validation rules                                                                   | High     | T2           | pending |
| T6   | Implement orchestrator `validator/validate.ts` — `validateTrip()`, `validateDay()`, `validateFolder()` with folder gating         | High     | T3, T4.1, T5 | pending |
| T7   | Delete old `validation/validate.ts`, update `index.ts` exports to point to new validator                                          | High     | T6           | pending |
| T8   | Write tests for all 21 rules (unit tests per rule + integration tests for orchestrator)                                           | High     | T6           | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] All 21 rule codes have at least one dedicated test
- [ ] No regressions on parsers or other consumers of `ValidationIssue`
- [ ] Old `validation/validate.ts` is deleted with no dangling imports
- [ ] `validateFolder` skips folder rules when file-level errors exist

---

## References

- Epic 1 design spec: `docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md` (F1.7 section)
- Format specification: `docs/trkip-format.md` (Section 8: Validation Rules)
- F1.1 types: `src/lib/trkip-format/types/` (Trip, Day, Item)
- GitHub issue: #107
- GitHub PR: #111

---

_Authored by: Clault KiperS 4.6_
