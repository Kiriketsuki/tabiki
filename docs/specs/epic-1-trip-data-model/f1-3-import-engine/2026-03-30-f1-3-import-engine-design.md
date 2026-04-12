# Feature: F1.3 Import Engine

## Overview

**User Story**: As a trip planner, I want to import `.trkip` files into my local database so that I can view, edit, and manage trips that were created externally (e.g., shared by a friend, exported from another device, or hand-written in Obsidian).

**Problem**: The app can parse and validate `.trkip` files (F1.1) and has a SQLite schema with repositories (F1.2), but there is no bridge between them. Parsed trip data cannot be persisted — users have no way to bring external trip data into the app.

**Out of Scope**:

- UI/UX for the import flow (covered by F1.9: Import Flow & Form Builder)
- Export engine (covered by F1.4)
- Real-time sync or cloud import
- Importing from non-`.trkip` formats (JSON, CSV, iCal)
- Obsidian-specific import handling (covered by F1.5)

---

## Success Condition

> This feature is complete when a `.trkip` folder (trip file + day files) can be imported into SQLite as a fully-formed trip with all days, items, destinations, and tags in a single atomic transaction — and when importing into an existing trip triggers a merge flow that lets the user choose how to resolve conflicts per day.

---

## Open Questions

| #   | Question                                                                                                    | Raised By     | Resolved                                                                              |
| :-- | :---------------------------------------------------------------------------------------------------------- | :------------ | :------------------------------------------------------------------------------------ |
| 1   | Should the merge UI show a diff of trip-level metadata (name, dates, destinations) or always take incoming? | Brainstorming | [x] Always take incoming — user should Cancel if they want to keep existing metadata. |

---

## Scope

### Must-Have

- **Import service orchestration**: parse -> validate -> map -> write, in that order, with clear error gates between stages. Acceptance: calling `importTrip(input)` with valid `.trkip` content produces a fully persisted trip in SQLite.
- **Three input adapters**: paste (single file), file picker (multi-file), folder (directory). Acceptance: each adapter produces a `Map<string, string>` consumable by `parseFolder()`.
- **Atomic transactions**: all writes (trip, destinations, days, items, tags) in a single `executeBatch()` call. Acceptance: if any INSERT fails, zero rows are written.
- **Rollback on failure**: failed imports leave zero data in SQLite. Acceptance: after a failed import, `findById(slug)` returns null.
- **Validation gate**: `validateForImport()` blocks on duplicate dates, duplicate item IDs, slug mismatch. Warns on dates outside trip range. Acceptance: import with duplicate dates returns errors and does not write.
- **Type mapping**: `mapTripFolder()` converts `TripFolder` (format types) to flat `MappedEntities` (persisted types). Acceptance: round-trip test — import a trip, export via repositories, compare field-by-field.
- **ID generation**: Trip ID = slug, Destination ID = nanoid, Day ID = `{slug}/{date}-{nanoid}`, Item ID = preserved from format. Acceptance: IDs conform to pattern after import.
- **Existing trip detection**: ImportService checks if trip slug already exists in SQLite. If yes, returns conflict status with the existing trip. Acceptance: importing a trip with a slug that already exists returns `{ status: 'conflict', existing: FullTrip }`.
- **Replace flow**: user can choose to replace an existing trip entirely (delete all + re-insert in single transaction). Acceptance: after replace, `findWithEverything(slug)` returns only the new data.
- **Merge service — stage**: incoming `TripFolder` held in Pinia store, not written to SQLite. Acceptance: during merge, no new rows appear in SQLite until apply.
- **Merge service — diff**: `computeMergePlan()` compares by date using deep equality (ignoring generated fields). Produces `MergePlan` with `newDays`, `conflictingDays`, `unchangedDays`. Acceptance: importing a trip with 2 new days, 1 identical day, and 1 modified day produces correct buckets.
- **Merge service — resolve**: per-conflict-day resolution with three options: keep-existing, take-incoming, cherry-pick items. Acceptance: each resolution type produces correct SQL statements.
- **Merge service — apply**: resolved `MergePlan` written in single `executeBatch()`. Acceptance: after apply, `findWithEverything(slug)` reflects all resolutions correctly.
- **Both `.trkip` and `.trkip.md` extensions accepted**. Acceptance: files with either extension are parsed and imported.

### Should-Have

- **Tags extraction**: extract `tags` array from trip extra_fields if present, persist to `trip_tags` table. Acceptance: a trip file with `tags: [japan, food]` in frontmatter produces two `trip_tags` rows after import.
- **Import warnings surfaced**: parse warnings and import validation warnings collected and returned to caller. Acceptance: a trip with a day outside the date range includes a warning in the result.

### Nice-to-Have

- **Progress callback**: `importTrip()` accepts an optional callback for progress reporting (useful for large trips). Acceptance: callback fires at each stage (parsing, validating, mapping, writing).

---

## Technical Plan

**Affected Components**:

New domain: `src/domains/trip-data/`

```
src/domains/trip-data/
├── services/
│   ├── import-service.ts        ← orchestrates: adapt → validate → map → write
│   └── merge-service.ts         ← stage → diff → resolve → apply
├── mappers/
│   ├── type-mapper.ts           ← mapTripFolder() public API
│   ├── trip-mapper.ts           ← Trip → PersistedTrip + PersistedDestination[]
│   ├── day-mapper.ts            ← Day → PersistedDay
│   └── item-mapper.ts           ← Item → PersistedItem
├── builders/
│   └── statement-builder.ts     ← MappedEntities → { sql, params }[]
├── validators/
│   └── import-validator.ts      ← validateForImport() pre-condition gate
├── adapters/
│   ├── paste-adapter.ts         ← single raw text → Map<string, string>
│   ├── file-adapter.ts          ← FileList → Map<string, string>
│   └── folder-adapter.ts        ← directory → Map<string, string>
├── stores/
│   └── import-store.ts          ← Pinia store with phase state machine
└── types/
    └── import-types.ts          ← ImportResult, MergePlan, DayConflict, etc.
```

Existing code consumed (read-only dependencies):

- `src/lib/trkip-format/` — `parseFolder()`, format types (`Trip`, `Day`, `Item`, `TripFolder`)
- `src/domains/trip/repositories/TripRepository.ts` — `findWithEverything()` for merge, `toRow()` logic reused by StatementBuilder
- `src/domains/trip/repositories/DayRepository.ts` — `toRow()` logic
- `src/domains/trip/repositories/DestinationRepository.ts` — `toRow()` logic
- `src/domains/itinerary/repositories/ItemRepository.ts` — `toRow()` logic
- `src/domains/trip/repositories/TripTagRepository.ts` — tag insert pattern
- `src/shared/db/SqliteAdapter.ts` — `executeBatch()` for atomic transactions
- `src/lib/trkip-format/ids/generate-id.ts` — `generateNanoid()`

**Data Model Changes**: None. F1.2 schema is sufficient. No new tables or columns.

**API Contracts**:

```typescript
// ImportService
importTrip(input: Map<string, string>): Promise<ImportResult>

type ImportResult =
  | { status: 'success'; trip: PersistedTrip; warnings: ValidationIssue[] }
  | { status: 'conflict'; existing: FullTrip; incoming: TripFolder; warnings: ValidationIssue[] }
  | { status: 'error'; errors: ValidationIssue[]; warnings: ValidationIssue[] }

replaceTrip(slug: string, folder: TripFolder): Promise<PersistedTrip>

// MergeService
computeMergePlan(incoming: TripFolder, existing: FullTrip): MergePlan
applyMergePlan(plan: MergePlan, resolutions: Map<string, DayResolution>): Promise<PersistedTrip>

// TypeMapper
mapTripFolder(folder: TripFolder): MappedEntities

// StatementBuilder
buildInsertStatements(entities: MappedEntities): Array<{ sql: string; params: unknown[] }>
buildReplaceStatements(slug: string, entities: MappedEntities): Array<{ sql: string; params: unknown[] }>

// ImportValidator
validateForImport(folder: TripFolder): ImportValidation
```

**Dependencies**:

- F1.1 (format library — parser, validator) — merged
- F1.2 (SQLite schema, repositories) — merged
- F0.3 (repository base) — merged

**Risks**:

| Risk                                                            | Likelihood | Mitigation                                                                                                                   |
| :-------------------------------------------------------------- | :--------- | :--------------------------------------------------------------------------------------------------------------------------- |
| `toRow()` logic drift between repositories and StatementBuilder | Medium     | Extract shared pure functions for column mapping; test both paths against same fixtures                                      |
| Large trip imports (100+ days) slow down `executeBatch()`       | Low        | Profile with synthetic large trip; `executeBatch` is already a single transaction — SQLite handles batch INSERTs efficiently |
| Deep equality comparison false positives from extra_fields      | Medium     | `normalizeForComparison()` must strip all generated/metadata fields consistently; fuzz test with extra_fields variations     |

---

## Acceptance Scenarios

```gherkin
Feature: F1.3 Import Engine
  As a trip planner
  I want to import .trkip files into my local database
  So that I can manage trips created externally

  Background:
    Given the SQLite database is initialized with the F1.2 schema
    And no trips exist in the database

  # --- Fresh Import ---

  Rule: Valid .trkip content is imported atomically

    Scenario: Import a complete trip folder
      Given a valid .trkip folder with a trip file and 3 day files
      And each day has 2-4 items with locations and costs
      When I import the folder
      Then the import status is "success"
      And the database contains 1 trip with the correct slug
      And the database contains 3 days linked to that trip
      And all items are persisted with correct day_id references
      And all destinations are persisted with generated nanoid IDs
      And day IDs follow the "{slug}/{date}-{nanoid}" pattern

    Scenario: Import preserves format-assigned item IDs
      Given a valid trip folder where items have IDs "item-001" and "item-002"
      When I import the folder
      Then item "item-001" exists in the database
      And item "item-002" exists in the database

    Scenario: Import extracts tags from trip extra_fields
      Given a valid trip file with frontmatter containing "tags: [japan, food, adventure]"
      When I import the folder
      Then the trip_tags table contains "japan", "food", and "adventure" for that trip

  Rule: Import accepts both .trkip and .trkip.md extensions

    Scenario Outline: Import files with supported extensions
      Given a valid trip folder using "<extension>" file extensions
      When I import the folder
      Then the import status is "success"

      Examples:
        | extension |
        | .trkip    |
        | .trkip.md |

  # --- Validation Gates ---

  Rule: Parse errors block import entirely

    Scenario: Import with malformed YAML frontmatter
      Given a trip folder where the trip file has invalid YAML frontmatter
      When I import the folder
      Then the import status is "error"
      And the errors include a parse error for the trip file
      And no data is written to the database

  Rule: Import validation blocks on relational inconsistencies

    Scenario: Import with duplicate dates across day files
      Given a trip folder with two day files both dated "2026-04-15"
      When I import the folder
      Then the import status is "error"
      And the errors include "duplicate dates"
      And no data is written to the database

    Scenario: Import with duplicate item IDs across days
      Given a trip folder where two different days contain an item with ID "item-dup"
      When I import the folder
      Then the import status is "error"
      And the errors include "duplicate item IDs"

    Scenario: Import with slug mismatch between trip and day files
      Given a trip file with slug "japan-2026"
      And a day file with trip reference "korea-2026"
      When I import the folder
      Then the import status is "error"
      And the errors include "slug mismatch"

    Scenario: Import with day outside trip date range produces warning
      Given a trip with start_date "2026-04-01" and end_date "2026-04-05"
      And a day file dated "2026-04-10"
      When I import the folder
      Then the import status is "success"
      And the warnings include "dates outside trip range"

  Rule: Failed imports leave zero data in the database

    Scenario: Atomic rollback on SQL failure
      Given a valid trip folder
      And the database is configured to fail on the third INSERT statement
      When I import the folder
      Then the import status is "error"
      And the database contains zero trips
      And the database contains zero days
      And the database contains zero items

  # --- Input Adapters ---

  Rule: Each input method produces valid input for the import service

    Scenario: Paste single trip file
      Given raw .trkip text content of a trip file pasted by the user
      When the paste adapter processes the input
      Then it produces a Map with one entry keyed by a generated filename

    Scenario: File picker with multiple files
      Given a FileList containing "trip.trkip", "day-1.trkip", and "day-2.trkip"
      When the file adapter processes the input
      Then it produces a Map with 3 entries keyed by filename

    Scenario: Folder with mixed file types
      Given a directory containing "trip.trkip", "day-1.trkip", "notes.txt", and "photo.jpg"
      When the folder adapter processes the input
      Then it produces a Map with 2 entries (only .trkip files)

  # --- Existing Trip Detection ---

  Rule: Importing a trip that already exists triggers conflict detection

    Scenario: Import detects existing trip by slug
      Given a trip with slug "japan-2026" already exists in the database
      And a valid import folder with trip slug "japan-2026"
      When I import the folder
      Then the import status is "conflict"
      And the result includes the existing FullTrip
      And the result includes the incoming TripFolder

  # --- Replace Flow ---

  Rule: Replace deletes all existing data and inserts new data atomically

    Scenario: Replace an existing trip entirely
      Given a trip "japan-2026" exists with 3 days and 10 items
      And a valid import folder with trip slug "japan-2026" containing 2 days and 5 items
      When I replace the trip
      Then the database contains exactly 2 days for "japan-2026"
      And the database contains exactly 5 items
      And no orphaned destinations, tags, or items remain

  # --- Merge Flow ---

  Rule: Merge plan correctly categorizes days by date comparison

    Scenario: Compute merge plan with mixed day states
      Given an existing trip "japan-2026" with days on "2026-04-01", "2026-04-02", "2026-04-03"
      And an incoming trip with days on "2026-04-01" (identical), "2026-04-02" (modified), "2026-04-04" (new)
      When I compute the merge plan
      Then newDays contains "2026-04-04"
      And conflictingDays contains "2026-04-02"
      And unchangedDays contains "2026-04-01"

  Rule: Merge resolutions are applied correctly

    Scenario: Keep existing day on conflict
      Given a merge plan with a conflicting day on "2026-04-02"
      And the resolution for "2026-04-02" is "keep-existing"
      When I apply the merge plan
      Then the day on "2026-04-02" retains its original items

    Scenario: Take incoming day on conflict
      Given a merge plan with a conflicting day on "2026-04-02"
      And the existing day has items "item-A", "item-B"
      And the incoming day has items "item-C", "item-D"
      And the resolution for "2026-04-02" is "take-incoming"
      When I apply the merge plan
      Then the day on "2026-04-02" has items "item-C" and "item-D"
      And items "item-A" and "item-B" no longer exist

    Scenario: Cherry-pick items from both sides
      Given a merge plan with a conflicting day on "2026-04-02"
      And the existing day has items "item-A", "item-B"
      And the incoming day has items "item-C", "item-D"
      And the resolution is cherry-pick with items "item-A" (existing) and "item-D" (incoming)
      When I apply the merge plan
      Then the day on "2026-04-02" has items "item-A" and "item-D"

  Rule: Merge writes are atomic

    Scenario: Merge apply wraps all changes in single transaction
      Given a merge plan with 2 new days and 1 resolved conflict
      When I apply the merge plan
      Then all changes are written in a single executeBatch call
      And if any statement fails, no changes are persisted
```

---

## Task Breakdown

| ID  | Task                                                                                                                                       | Priority | Dependencies   | Status  |
| :-- | :----------------------------------------------------------------------------------------------------------------------------------------- | :------- | :------------- | :------ |
| T1  | Define import types (`import-types.ts`): `ImportResult`, `MappedEntities`, `MergePlan`, `DayConflict`, `DayResolution`, `ImportValidation` | High     | None           | pending |
| T2  | Implement input adapters: `paste-adapter.ts`, `file-adapter.ts`, `folder-adapter.ts`                                                       | High     | None           | pending |
| T3  | Implement import validator (`import-validator.ts`): `validateForImport()` with duplicate date, duplicate ID, slug mismatch checks          | High     | T1             | pending |
| T4  | Implement type mappers: `trip-mapper.ts`, `day-mapper.ts`, `item-mapper.ts`, `type-mapper.ts` (public `mapTripFolder()`)                   | High     | T1             | pending |
| T5  | Extract shared `toRow()` pure functions from repositories for reuse by StatementBuilder                                                    | High     | None           | pending |
| T6  | Implement statement builder (`statement-builder.ts`): `buildInsertStatements()`, `buildReplaceStatements()`                                | High     | T4, T5         | pending |
| T7  | Implement import service (`import-service.ts`): orchestration + existing trip detection                                                    | High     | T2, T3, T4, T6 | pending |
| T8  | Implement merge service — `computeMergePlan()` with deep equality + `normalizeForComparison()`                                             | High     | T1, T4         | pending |
| T9  | Implement merge service — `applyMergePlan()` with resolution handling                                                                      | High     | T6, T8         | pending |
| T10 | Implement Pinia import store (`import-store.ts`): phase state machine, actions, immutable transitions                                      | Med      | T7, T9         | pending |
| T11 | Integration tests: full import round-trip (parse → validate → map → write → read back)                                                     | High     | T7             | pending |
| T12 | Integration tests: merge flow (stage → diff → resolve → apply → verify)                                                                    | High     | T9             | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on F1.1 format library tests (282 existing)
- [ ] No regressions on F1.2 repository tests
- [ ] Import + read-back produces field-identical data to the original `.trkip` input (round-trip fidelity)
- [ ] `executeBatch()` atomicity verified: partial failure leaves zero rows
- [ ] Merge deep equality ignores all generated fields and produces no false positives on fixture data
- [ ] StatementBuilder output matches repository `toRow()` output for the same entities

---

## References

- Design spec: `docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md` (lines 272-344)
- Feature spec (lightweight): `FEATURE_SPEC.md`
- F1.1 format library: `src/lib/trkip-format/`
- F1.2 repositories: `src/domains/trip/repositories/`, `src/domains/itinerary/repositories/`
- Issue: #99
- PR: #103

---

_Authored by: Clault KiperS 4.6_
