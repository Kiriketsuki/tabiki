# Feature: F1.4 Export Engine

## Overview

**User Story**: As a trip planner, I want to export my trips from the app as `.trkip` files so that I can share them with others, back them up, or open them in Obsidian.

**Problem**: The app can import `.trkip` files into SQLite (F1.3) and has serializers that produce `.trkip` content (F1.1), but there is no bridge from persisted data back to the format. Users cannot get their trip data out of the app.

**Out of Scope**:

- UI/UX for the export flow (covered by F1.9: Import Flow & Form Builder)
- Obsidian-specific export handling (covered by F1.5)
- Cloud export or real-time sync
- Exporting to non-`.trkip` formats (JSON, CSV, iCal)
- Skill package export (covered by F1.8)

---

## Success Condition

> This feature is complete when a persisted trip can be exported to `.trkip` files via a zip download, and re-importing the exported files produces data identical to the original.

---

## Open Questions

| #   | Question          | Raised By | Resolved |
| :-- | :---------------- | :-------- | :------- |
| 1   | None at this time | —         | —        |

---

## Scope

### Must-Have

- **Core export pipeline**: `ExportService.exportTrip(slug, options)` loads a `FullTrip` from `TripRepository.findWithEverything()`, reverse-maps it to a `TripFolder`, and serializes via `serializeFolder()`. Acceptance: calling `exportTrip(slug)` with a valid slug produces a `Map<string, string>` matching the original `.trkip` files.
- **Reverse mapper**: `reverseMapFolder(fullTrip, options)` converts `PersistedTrip` → `Trip`, `PersistedDay` → `Day`, `PersistedItem` → `Item`. Acceptance: round-trip test — import a trip, export it, re-import, compare field-by-field.
- **Extra fields round-trip**: `extra_fields` from the persisted trip are merged back into the frontmatter object (not under a separate key). Acceptance: a trip imported with unknown frontmatter keys exports those keys in the same position.
- **Tags reconstruction**: tags from `trip_tags` table are injected back into the frontmatter as a `tags` array. Acceptance: a trip imported with `tags: [japan, food]` exports with the same tags array.
- **Cost passthrough**: costs are stored and exported as-is — F1.3's forward mapper assigns `cost: item.cost` verbatim (`item-mapper.ts:16`), so no minor-unit conversion occurs. Acceptance: a cost of `1250` in the `.trkip` file round-trips as `1250`.
- **Sort order preservation**: destinations sorted by `sort_order`, days sorted by `day_number`, items sorted by `sort_order`. Acceptance: exported order matches import order.
- **Extension option**: `ExportOptions.md` (default: `false`) controls file extensions — `.trkip` by default, `.trkip.md` when `true`. Acceptance: exporting with `{ md: true }` produces filenames ending in `.trkip.md`.
- **Day filter option**: `ExportOptions.days` (optional `number[]`) filters export to specific day numbers. Acceptance: exporting with `{ days: [1, 3] }` produces only `day-1.trkip` and `day-3.trkip` plus `trip.trkip`.
- **Zip adapter**: `exportToZip(result)` produces a `Blob` containing a zip archive with a folder named after the trip slug. `downloadZip(blob, filename)` triggers a browser download. Acceptance: downloading and unzipping produces the same file structure as the `Map<string, string>`.
- **Throws on missing trip**: `exportTrip(slug)` throws if the trip does not exist. Acceptance: calling with a non-existent slug throws an error, not a null return.

### Should-Have

- **Optional verification**: `ExportOptions.verify` (default: `false`) re-parses the serialized output using F1.1 parsers and diffs trip identity fields (`name`, `slug`, `start_date`, `end_date`, `home_currency`, `status`) and day header fields (`date`, `day_number`, `title`) against the original. Acceptance: verification catches an intentionally introduced field mismatch and reports it in `VerificationResult`.
- **Export metadata**: `ExportResult` includes `tripSlug`, `exportedAt` (ISO timestamp), `dayCount`, `itemCount`. Acceptance: metadata matches the exported content.

### Nice-to-Have

- **Progress callback**: `ExportOptions.onProgress?` callback for progress reporting during large exports. Acceptance: callback fires at each stage (loading, mapping, serializing, zipping).

---

## Technical Plan

**Affected Components**:

New files in `src/domains/trip-data/`:

```
src/domains/trip-data/
├── types/
│   └── export-types.ts          ← ExportOptions, ExportResult, VerificationResult, FieldMismatch, ExportPhase
├── mappers/
│   └── reverse-mapper.ts        ← reverseMapTrip, reverseMapDay, reverseMapFolder
├── services/
│   └── export-service.ts        ← ExportService class
├── adapters/
│   └── zip-adapter.ts           ← exportToZip, downloadZip
└── stores/
    └── export-store.ts          ← Pinia store with phase state machine
```

Existing code consumed (read-only dependencies):

- `src/lib/trkip-format/serializer/folder-serializer.ts` — `serializeFolder()`
- `src/lib/trkip-format/serializer/trip-serializer.ts` — `serializeTrip()`
- `src/lib/trkip-format/serializer/day-serializer.ts` — `serializeDay()`
- `src/lib/trkip-format/parser/` — `parseFolder()` (used by verification pass)
- `src/domains/trip/repositories/TripRepository.ts` — `findWithEverything()`
- `src/domains/trip/models/persisted.ts` — `PersistedTrip`, `PersistedDestination`, `PersistedDay`, `FullTrip`
- `src/domains/itinerary/models/persisted.ts` — `PersistedItem`
- `src/lib/trkip-format/types/trip.ts` — `Trip`, `Destination`
- `src/lib/trkip-format/types/day.ts` — `Day`, `Item`, `Cost`, `Location`
- `src/lib/trkip-format/types/common.ts` — `TripFolder`

**Data Model Changes**: None. F1.2 schema is sufficient. No new tables or columns.

**API Contracts**:

```typescript
// export-types.ts

interface ExportOptions {
  readonly md?: boolean // file extension: .trkip (default) or .trkip.md
  readonly verify?: boolean // re-parse output and diff against input (default: false)
  readonly days?: readonly number[] // filter to specific day_numbers (default: all days)
}

interface ExportResult {
  readonly files: Map<string, string> // filename → serialized content
  readonly tripSlug: string
  readonly exportedAt: string // ISO timestamp
  readonly dayCount: number
  readonly itemCount: number
}

interface VerificationResult {
  readonly passed: boolean
  readonly mismatches: readonly FieldMismatch[]
}

interface FieldMismatch {
  readonly file: string
  readonly field: string
  readonly expected: unknown
  readonly actual: unknown
}

type ExportPhase = 'idle' | 'exporting' | 'zipping' | 'complete' | 'error'

// reverse-mapper.ts
function reverseMapTrip(
  trip: PersistedTrip,
  destinations: PersistedDestination[],
  tags: string[],
): Trip
function reverseMapDay(day: PersistedDay, items: PersistedItem[]): Day
function reverseMapFolder(
  fullTrip: FullTrip,
  options?: ExportOptions,
): TripFolder

// export-service.ts
class ExportService {
  constructor(findWithEverything: (slug: string) => Promise<FullTrip | null>)
  exportTrip(slug: string, options?: ExportOptions): Promise<ExportResult>
}

// zip-adapter.ts
function exportToZip(result: ExportResult): Blob
function downloadZip(blob: Blob, filename?: string): void

// export-store.ts (Pinia)
// state: { phase, result, error }
// actions: exportTrip(slug, options, findWithEverything), downloadAsZip(result?), reset()
```

**Dependencies**:

- F1.1 (format library — serializers, parsers) — merged
- F1.2 (SQLite schema, repositories) — merged
- F1.3 (import engine — used for round-trip testing) — merged
- `fflate` — new npm dependency for zip creation (~11.5KB gzipped, `zipSync()` with direct buffers)

**Risks**:

| Risk                                                                                                       | Likelihood | Mitigation                                                                                                   |
| :--------------------------------------------------------------------------------------------------------- | :--------- | :----------------------------------------------------------------------------------------------------------- |
| Reverse mapper misses an `extra_fields` key or puts it in the wrong position                               | Medium     | Fuzz test with randomized extra fields; round-trip integration test catches drift                            |
| `serializeFolder()` always outputs `.trkip` keys — renaming to `.trkip.md` may break if serializer changes | Low        | Extension renaming happens after serialization as a simple string replace on map keys; unit test covers this |
| `fflate` CRC errors with streaming API                                                                     | Low        | Use `zipSync()` with `Uint8Array` buffers only — no streaming. Confirmed safe per research                   |

---

## Acceptance Scenarios

```gherkin
Feature: F1.4 Export Engine
  As a trip planner
  I want to export my trips as .trkip files
  So that I can share, back up, or edit them externally

  Background:
    Given the SQLite database is initialized with the F1.2 schema
    And a trip "japan-2026" exists with 3 days, 8 items, 2 destinations, and tags "japan" and "food"

  # --- Core Export Pipeline ---

  Rule: Persisted trips are exported as serialized .trkip files

    Scenario: Export a complete trip
      When I export trip "japan-2026"
      Then the export status is "complete"
      And the result contains a file "trip.trkip"
      And the result contains files "day-1.trkip", "day-2.trkip", "day-3.trkip"
      And each file contains valid YAML frontmatter and markdown body

    Scenario: Export preserves all trip metadata
      When I export trip "japan-2026"
      Then the trip file contains the correct name, slug, start_date, end_date, home_currency, and status
      And the trip file contains 2 destinations in sort_order
      And the trip file contains tags "japan" and "food" in the frontmatter

    Scenario: Export preserves all day and item data
      When I export trip "japan-2026"
      Then each day file contains the correct date, day_number, title, and cities
      And each day file contains items with preserved IDs, types, names, times, locations, and costs

  Rule: Extra fields round-trip without loss

    Scenario: Export reconstructs unknown frontmatter keys
      Given trip "japan-2026" was imported with extra frontmatter key "weather_api" set to "openmeteo"
      When I export trip "japan-2026"
      Then the trip file frontmatter contains "weather_api: openmeteo"

  Rule: Costs are exported as-is (no minor-unit conversion)

    Scenario: Export passes through cost amounts unchanged
      Given an item has cost amount 1250 and currency "JPY"
      When I export the trip containing that item
      Then the exported item cost amount is 1250

  # --- Export Options ---

  Rule: File extension is configurable

    Scenario: Export with default .trkip extension
      When I export trip "japan-2026"
      Then all filenames end with ".trkip"

    Scenario: Export with .trkip.md extension
      When I export trip "japan-2026" with option md set to true
      Then all filenames end with ".trkip.md"

  Rule: Day filtering limits exported days

    Scenario: Export specific days only
      When I export trip "japan-2026" with option days set to [1, 3]
      Then the result contains "trip.trkip", "day-1.trkip", and "day-3.trkip"
      And the result does not contain "day-2.trkip"
      And dayCount is 2

    Scenario: Export with empty days filter exports nothing but trip
      When I export trip "japan-2026" with option days set to []
      Then the result contains only "trip.trkip"
      And dayCount is 0

  # --- Verification ---

  Rule: Optional verification detects round-trip mismatches

    Scenario: Verification passes on clean export
      When I export trip "japan-2026" with option verify set to true
      Then the verification result passed is true
      And mismatches is empty

    Scenario: Verification catches field mismatch
      Given the reverse mapper intentionally corrupts the trip name
      When I export trip "japan-2026" with option verify set to true
      Then the verification result passed is false
      And mismatches contains an entry for field "name" in file "trip.trkip"

  # --- Zip Download ---

  Rule: Export result can be downloaded as a zip archive

    Scenario: Download trip as zip
      Given I have exported trip "japan-2026"
      When I download the result as a zip
      Then a zip file named "japan-2026.zip" is produced
      And the zip contains a folder "japan-2026/"
      And the folder contains "trip.trkip" and all day files

  # --- Round-Trip Fidelity ---

  Rule: Export and re-import produces identical data

    Scenario: Full round-trip fidelity
      Given a .trkip folder with a trip and 3 days
      And the folder is imported into the database
      When I export the imported trip
      And I re-import the exported files into a fresh database
      Then the re-imported trip matches the original import field-by-field
      And all destinations, days, items, and tags are identical

  # --- Error Handling ---

  Rule: Exporting a non-existent trip throws an error

    Scenario: Export non-existent trip
      When I attempt to export trip "nonexistent-trip"
      Then an error is thrown with message indicating trip not found

  # --- Pinia Store ---

  Rule: Export store manages phase transitions

    Scenario: Store tracks export phases
      When I trigger exportTrip via the store for "japan-2026"
      Then the phase transitions through "exporting" to "complete"
      And the result is stored in state

    Scenario: Store tracks zip download phase
      Given an export result is stored in the store
      When I trigger downloadAsZip via the store
      Then the phase transitions through "zipping" to "complete"

    Scenario: Store resets to idle
      Given an export is complete
      When I reset the store
      Then the phase is "idle"
      And result is null
      And error is null
```

---

## Task Breakdown

| ID   | Task                                                                                                                                                                               | Priority | Dependencies | Status  |
| :--- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Define export types (`export-types.ts`): `ExportOptions`, `ExportResult`, `ExportPhase`, `VerificationResult`, `FieldMismatch`                                                     | High     | None         | pending |
| T2   | Implement reverse mapper (`reverse-mapper.ts`): `reverseMapTrip()`, `reverseMapDay()`, `reverseMapFolder()` with extra_fields merge, cost conversion, sort ordering, day filtering | High     | T1           | pending |
| T2.1 | Unit tests for reverse mapper: round-trip each entity, edge cases (empty body, no destinations, extra_fields, cost conversion, day filter)                                         | High     | T2           | pending |
| T3   | Implement export service (`export-service.ts`): `ExportService` class with `exportTrip()` orchestration, extension renaming, optional verification                                 | High     | T2           | pending |
| T3.1 | Unit tests for export service: mock repository, verify pipeline, extension renaming, verification pass                                                                             | High     | T3           | pending |
| T4   | Install `fflate` dependency                                                                                                                                                        | High     | None         | pending |
| T5   | Implement zip adapter (`zip-adapter.ts`): `exportToZip()` with `zipSync()`, `downloadZip()` with DOM download                                                                      | High     | T1, T4       | pending |
| T5.1 | Unit tests for zip adapter: verify zip structure, folder naming, file contents                                                                                                     | High     | T5           | pending |
| T6   | Implement Pinia export store (`export-store.ts`): phase state machine, `exportTrip()`, `downloadAsZip()`, `reset()` actions                                                        | Med      | T3, T5       | pending |
| T6.1 | Unit tests for export store: phase transitions, error handling, reset                                                                                                              | Med      | T6           | pending |
| T7   | Integration test: full round-trip (import `.trkip` folder → export → re-import → diff)                                                                                             | High     | T3           | pending |
| T8   | BDD feature file (`export-engine.feature`): Gherkin scenarios from acceptance criteria above                                                                                       | Med      | T7           | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on F1.1 format library tests
- [ ] No regressions on F1.2 repository tests
- [ ] No regressions on F1.3 import engine tests
- [ ] Round-trip fidelity verified: import → export → re-import produces field-identical data
- [ ] `fflate` zip output can be unzipped by standard tools and contains correct file structure
- [ ] Verification mode (`verify: true`) catches intentionally introduced mismatches

---

## References

- F1.3 Import Engine spec: `f1-3-import-engine-spec.md` (symmetric counterpart)
- Design spec: `docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md`
- F1.1 format library: `src/lib/trkip-format/`
- F1.2 repositories: `src/domains/trip/repositories/`, `src/domains/itinerary/repositories/`
- F1.3 import engine: `src/domains/trip-data/`
- Branch: `feature/101-feature-f1-4-export-engine`

---

_Authored by: Clault KiperS 4.6_
