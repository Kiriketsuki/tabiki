# Epic 1: Trip Data Model & Structured Language — Design Spec

## Context

Epic 1 builds the `.trkip` interchange format and core data schema — the spine everything in trKip Planner builds on. It defines how trip data is structured, stored, validated, imported, and exported. The format is designed to be AI-agnostic: any agent (or human) can produce valid `.trkip` files, and the app consumes them through a single import flow.

This spec depends on Epic 0 (Foundation) being complete: SQLite migration infrastructure (F0.3), repository base classes, and testing setup.

### F0.3 Dependency: Expected Repository Base Contract

Epic 1 repositories extend a base class from F0.3. The minimum expected interface:

```typescript
interface RepositoryBase<T> {
  db: Database // wa-sqlite database instance
  findById(id: string): Promise<T | null>
  findAll(filter?: Partial<T>): Promise<T[]>
  create(entity: T): Promise<void>
  update(id: string, changes: Partial<T>): Promise<void>
  delete(id: string): Promise<void>
  transaction<R>(fn: () => Promise<R>): Promise<R>
}
```

If F0.3 is not yet complete, Epic 1 repositories can be stubbed against this interface.

## Design Decisions

| Decision               | Choice                                    | Rationale                                                                                                                        |
| ---------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Format philosophy      | **Hybrid**                                | YAML frontmatter for machine-reliable structured data, markdown body for human-enriched notes and descriptions                   |
| File structure         | **Trip folder + day files**               | `trip.trkip` for metadata, `day-{n}.trkip` per day. Maps naturally to Obsidian's folder/note model                               |
| Item representation    | **Frontmatter array + markdown sections** | `items:` YAML array in frontmatter, `## Item Name` sections in body for notes                                                    |
| ID format              | **Slug + short UUID**                     | `meiji-shrine-a7k2` — human-readable, collision-resistant, stable across reorders                                                |
| Trip↔day linking       | **Convention-based**                      | Glob `*.trkip`, filter by `type` field, order by `date`. No manifest to maintain                                                 |
| Currency               | **Original per item, home at trip level** | Items store `{ amount, currency }`. Trip declares `home_currency`. Conversion computed at display time                           |
| Location granularity   | **Tiered**                                | `name` required, `address`/`lat`/`lng`/`place_id` optional. App enriches missing fields when online                              |
| Obsidian compatibility | **Passive**                               | Files open cleanly in Obsidian. No wikilinks, Dataview fields, or Obsidian-specific features in the format                       |
| Validation             | **Tiered (errors + warnings)**            | Errors block import (invalid YAML, missing required fields). Warnings show but don't block (missing coords, unknown categories)  |
| Import UI framing      | **Generic "Import" with ✨ icon**         | No "AI" labeling. The import flow accepts `.trkip` from any source — AI, hand-written, or form-built                             |
| Import conflicts       | **Staging area + visual merge UI**        | Imported content lands in staging, dual-timeline comparison for conflicting days, per-item cherry-picking                        |
| Architecture           | **Format-first (standalone library)**     | `src/lib/trkip-format/` is a pure TypeScript library with zero Vue/SQLite deps. App domain layer composes it with storage and UI |

---

## Feature Specifications

### F1.1: Format Specification

#### File Types

Two file types, distinguished by the `type` frontmatter field:

| File            | `type` value | Purpose                | Required fields                                                                                     |
| --------------- | ------------ | ---------------------- | --------------------------------------------------------------------------------------------------- |
| `trip.trkip`    | `trip`       | Trip-level metadata    | `type`, `format_version`, `name`, `slug`, `start_date`, `end_date`, `destinations`, `home_currency` |
| `day-{n}.trkip` | `day`        | Single day's itinerary | `type`, `format_version`, `trip`, `date`, `day_number`, `items`                                     |

#### Format Version

Every `.trkip` file includes `format_version: "1.0"` in frontmatter. The parser uses this for forwards/backwards compatibility handling.

#### Trip File Structure

```yaml
---
type: trip
format_version: '1.0'
name: 'Tokyo & Kyoto 2026'
slug: tokyo-kyoto-2026
start_date: 2026-07-15
end_date: 2026-07-22
destinations:
  - name: Tokyo
    country: JP
  - name: Kyoto
    country: JP
home_currency: SGD
status: planning
tags: []
---
A week exploring Tokyo's energy and Kyoto's tranquility.
Pack light — July is hot and humid.
```

#### Day File Structure

```yaml
---
type: day
format_version: "1.0"
trip: tokyo-kyoto-2026
date: 2026-07-15
day_number: 1
title: "Harajuku & Shibuya"
items:
  - id: meiji-shrine-a7k2
    type: activity
    name: Meiji Shrine
    time_start: "09:00"
    time_end: "10:30"
    duration: 90
    location:
      name: Meiji Shrine
      address: 1-1 Yoyogikamizonocho, Shibuya
      lat: 35.6764
      lng: 139.6993
    cost:
      amount: 0
      currency: JPY
    category: sightseeing
    booked: false
  - id: lunch-ichiran-b3m9
    type: meal
    name: Lunch at Ichiran
    time_start: "12:00"
    duration: 45
    location:
      name: Ichiran Shibuya
    cost:
      amount: 1500
      currency: JPY
    category: food
    booked: false
---

## Meiji Shrine
Early morning is best — fewer crowds. Enter from the Harajuku side.

## Lunch at Ichiran
The Shibuya branch has shorter queues. Order extra noodles (kaedama) for ¥210.
```

#### Item Types

`activity`, `meal`, `transport`, `stay`, `shopping`, `rest`

#### Item Categories

Open-ended string (not an enum). Common values: `sightseeing`, `food`, `nightlife`, `culture`, `nature`, `shopping`, `transport`, `accommodation`. Validation warns on unrecognized categories but does not reject.

#### Discovery Rules

1. Trip folder name = trip slug
2. Files with `type: trip` = trip metadata (exactly one per folder)
3. Files with `type: day` = day files, ordered by `date` field
4. Other `.trkip` files in the folder are ignored with a warning

#### Item Fields Reference

| Field        | Type    | Required | Description                                                         |
| ------------ | ------- | -------- | ------------------------------------------------------------------- |
| `id`         | string  | yes      | Slug + 4-char UUID (e.g., `meiji-shrine-a7k2`)                      |
| `type`       | string  | yes      | One of: `activity`, `meal`, `transport`, `stay`, `shopping`, `rest` |
| `name`       | string  | yes      | Display name                                                        |
| `time_start` | string  | no       | `HH:MM` format                                                      |
| `time_end`   | string  | no       | `HH:MM` format                                                      |
| `duration`   | integer | no       | Minutes                                                             |
| `location`   | object  | no       | See Location fields                                                 |
| `cost`       | object  | no       | See Cost fields                                                     |
| `category`   | string  | no       | Open-ended category string                                          |
| `booked`     | boolean | no       | Default `false`                                                     |

#### Location Fields

| Field      | Type   | Required                  | Description               |
| ---------- | ------ | ------------------------- | ------------------------- |
| `name`     | string | yes (if location present) | Place name                |
| `address`  | string | no                        | Street address            |
| `lat`      | number | no                        | Latitude                  |
| `lng`      | number | no                        | Longitude                 |
| `place_id` | string | no                        | Foursquare/OSM identifier |

#### Cost Fields

| Field      | Type   | Required              | Description            |
| ---------- | ------ | --------------------- | ---------------------- |
| `amount`   | number | yes (if cost present) | Monetary amount        |
| `currency` | string | yes (if cost present) | ISO 4217 currency code |

---

### F1.2: Core SQLite Schema

The schema normalizes the `.trkip` format for relational queries. All tables use text primary keys (slugs/nanoids) to avoid ID conflicts on merge/import.

#### Tables

```sql
trips (
  id              TEXT PRIMARY KEY,   -- the slug from frontmatter (e.g., 'tokyo-kyoto-2026'), NOT a nanoid
  name            TEXT NOT NULL,
  start_date      TEXT NOT NULL,      -- ISO 8601
  end_date        TEXT NOT NULL,
  home_currency   TEXT NOT NULL,      -- ISO 4217
  status          TEXT NOT NULL DEFAULT 'planning',  -- planning | active | completed
  format_version  TEXT NOT NULL,      -- preserved from import for compatibility
  tags            TEXT,               -- JSON array string, forward compat (e.g., '["asia","summer"]')
  description     TEXT,               -- markdown body from trip.trkip
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
)

destinations (
  id              TEXT PRIMARY KEY,   -- nanoid
  trip_id         TEXT NOT NULL REFERENCES trips(id),
  name            TEXT NOT NULL,
  country         TEXT,               -- ISO 3166-1 alpha-2
  sort_order      INTEGER NOT NULL
)

days (
  id              TEXT PRIMARY KEY,   -- nanoid
  trip_id         TEXT NOT NULL REFERENCES trips(id),
  date            TEXT NOT NULL,      -- ISO 8601
  day_number      INTEGER NOT NULL,
  title           TEXT,
  format_version  TEXT NOT NULL,      -- preserved from import
  notes           TEXT,               -- markdown body from day file
  UNIQUE(trip_id, date),
  UNIQUE(trip_id, day_number)
)

items (
  id              TEXT PRIMARY KEY,   -- slug-uuid (e.g., 'meiji-shrine-a7k2')
  day_id          TEXT NOT NULL REFERENCES days(id),
  type            TEXT NOT NULL,
  name            TEXT NOT NULL,
  time_start      TEXT,               -- HH:MM
  time_end        TEXT,
  duration        INTEGER,            -- minutes
  category        TEXT,
  notes           TEXT,               -- markdown section content
  booked          INTEGER NOT NULL DEFAULT 0,
  sort_order      INTEGER NOT NULL,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
)

locations (
  id              TEXT PRIMARY KEY,   -- nanoid
  item_id         TEXT NOT NULL UNIQUE REFERENCES items(id),
  name            TEXT NOT NULL,
  address         TEXT,
  lat             REAL,
  lng             REAL,
  place_id        TEXT
)

costs (
  id              TEXT PRIMARY KEY,   -- nanoid
  item_id         TEXT NOT NULL UNIQUE REFERENCES items(id),
  amount          REAL NOT NULL,
  currency        TEXT NOT NULL       -- ISO 4217
)
```

#### Design Notes

- **Locations and costs as separate tables** — optional by design (tiered location model), keeps items table clean. One-to-one via `UNIQUE` on `item_id`.
- **`sort_order` on items** — preserves manual ordering independent of time (some items may not have times).
- **All dates as TEXT** — ISO 8601 strings sort lexicographically. SQLite has no native date type.
- **`trips.id` IS the slug** — the `slug` field from frontmatter is used directly as the primary key, NOT a generated nanoid. This keeps SQLite IDs consistent with `.trkip` file references.
- **`format_version` preserved** — stored in both `trips` and `days` tables for compatibility diagnostics and re-export fidelity.
- **`tags` stored as JSON string** — forward compatibility: `tags: []` is preserved on import as a serialized JSON array. No tags table or indexing until a future epic.
- **`status` allowed values** — `planning`, `active`, `completed`. Transitions defined in Epic 6 (F6.1); Epic 1 only uses `planning`.
- **No bookings table** — deferred to Epic 4. Schema designed for extension.

---

### F1.3 & F1.4: Import & Export Engines

#### Architecture

```
src/domains/trip-data/
├── services/
│   ├── import-service.ts    ← .trkip content → validate → SQLite
│   ├── export-service.ts    ← SQLite → .trkip content
│   └── merge-service.ts     ← staging area + conflict resolution
├── repositories/
│   ├── trip-repository.ts
│   ├── day-repository.ts
│   ├── item-repository.ts
│   ├── location-repository.ts
│   └── cost-repository.ts
```

#### Import Flow

1. Raw input received (paste / files / folder)
2. Format library parses and validates
3. If errors → show errors, block import
4. If clean or warnings-only → show timeline preview (see F1.9)
5. If importing into existing trip with overlapping days → enter merge flow
6. User confirms → `import-service` writes through repositories to SQLite
7. All writes wrapped in a single transaction (no partial imports)

#### Export Flow

1. Query repositories for trip + days + items (with locations, costs)
2. Assemble `TripBundle` (format library types)
3. Serialize via format library to `Map<string, string>` (filename → content)
4. App layer writes to filesystem or offers download as zip
5. For Obsidian export: use `.trkip.md` extension instead of `.trkip`

#### Merge Service

Handles importing into an existing trip with overlapping days:

1. **Stage** — parsed `TripBundle` stored in Pinia store as pending import (not written to SQLite)
2. **Diff** — compare by `date`. Produce a `MergePlan`:
   - `newDays` — dates not in existing trip (auto-add)
   - `conflictingDays` — same date, different content (user resolves)
   - `unchangedDays` — identical content (auto-skip)
3. **Resolve** — user works through dual-timeline merge UI per conflicting day, cherry-picking items
4. **Apply** — resolved `MergePlan` written through repositories in a single transaction

#### Merge Data Types

```typescript
interface MergePlan {
  newDays: Day[]
  conflictingDays: DayConflict[]
  unchangedDays: Day[]
}

interface DayConflict {
  date: string
  existing: Day
  incoming: Day
  items: ItemConflict[]
}

interface ItemConflict {
  type: 'added' | 'removed' | 'modified'
  // 'added'    = exists in incoming, not in existing (new item from import)
  // 'removed'  = exists in existing, not in incoming (would be dropped)
  // 'modified' = same item ID, different content
  existing?: Item // present for 'removed' and 'modified'
  incoming?: Item // present for 'added' and 'modified'
}
```

---

### F1.5: Obsidian Compatibility

Passive compatibility — no Obsidian-specific features in the format.

#### What Works

| Obsidian Feature | Behavior                                                                             |
| ---------------- | ------------------------------------------------------------------------------------ |
| File opening     | Opens as note (user enables "Detect all file extensions" or uses `.trkip.md` export) |
| Frontmatter      | Renders as Properties panel                                                          |
| Markdown body    | `## Heading` sections render normally                                                |
| Folder structure | Trip folder appears as Obsidian folder                                               |
| Search           | Full-text search finds `.trkip` content                                              |

#### Extension Strategy

- `.trkip` — canonical extension, used by the app
- `.trkip.md` — Obsidian export extension, added by export engine when user selects "for Obsidian"

#### What We Don't Do

- No `[[wikilinks]]` in the format
- No Dataview inline fields
- No Obsidian-specific plugins required
- `tags: []` field exists but is unpopulated

#### Acceptance Criteria

1. A `.trkip` trip folder copied into an Obsidian vault opens without errors
2. Frontmatter renders as Properties in each file
3. Markdown sections are readable and formatted
4. Files are searchable via Obsidian search
5. No Obsidian console errors

---

### F1.6: Format Documentation

A markdown document covering the complete `.trkip` format specification:

- Format overview — what `.trkip` is, folder structure, file types
- Trip file reference — all fields, required vs. optional, types, examples
- Day file reference — all fields, item structure, location/cost sub-objects
- Item types and categories — allowed values with descriptions
- ID format — slug + UUID suffix convention
- Validation rules — what produces errors vs. warnings
- Complete examples — full trip folder with 2-3 day files
- Changelog — format version history

Lives at `docs/trkip-format.md` in the repo. Bundled into the skill package as `schema.md`.

---

### F1.7: Validation Engine

Part of the format library (`src/lib/trkip-format/validator/`). Two-tier validation: errors block import, warnings don't.

#### Error Rules (block import)

| Rule                     | Applies to | Description                     |
| ------------------------ | ---------- | ------------------------------- |
| Invalid YAML             | all files  | Frontmatter cannot be parsed    |
| Missing `type`           | all files  | No `type` field in frontmatter  |
| Invalid `type`           | all files  | `type` not in `['trip', 'day']` |
| Missing `date`           | day files  | No `date` field                 |
| Invalid date format      | all dates  | Not ISO 8601                    |
| Duplicate item IDs       | day files  | Two items with the same `id`    |
| Missing item `name`      | items      | Item has no `name` field        |
| Missing item `type`      | items      | Item has no `type` field        |
| Invalid item `type`      | items      | Not in allowed item types       |
| Missing `format_version` | all files  | No version field                |

#### Warning Rules (show, don't block)

| Rule                                 | Applies to | Description                                                          |
| ------------------------------------ | ---------- | -------------------------------------------------------------------- |
| Missing coordinates                  | locations  | Location has `name` but no `lat`/`lng`                               |
| Coordinates at (0,0)                 | locations  | Likely default/placeholder                                           |
| Missing cost                         | items      | Item has no cost data                                                |
| Unknown category                     | items      | Category not in common values list                                   |
| Date gaps                            | folder     | Days don't form a contiguous range                                   |
| Day count mismatch                   | folder     | Number of day files doesn't match date range                         |
| Missing trip file                    | folder     | No file with `type: trip`                                            |
| Orphan day files                     | folder     | Day references a trip slug that doesn't match folder                 |
| Tags present                         | trips      | Tags will be stored but not indexed — informational                  |
| `day_number` / `date` mismatch       | days       | `day_number` does not match chronological position implied by `date` |
| `time_end` / `duration` inconsistent | items      | Both present but `time_end - time_start ≠ duration`                  |

#### Validation Output

```typescript
interface ValidationResult {
  valid: boolean // true if zero errors (warnings OK)
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}

interface ValidationIssue {
  code: string // e.g., 'MISSING_DATE', 'UNKNOWN_CATEGORY'
  message: string // human-friendly description
  file?: string // which file
  field?: string // which field (dot-path, e.g., 'items[0].location.lat')
  severity: 'error' | 'warning'
}
```

---

### F1.8: Skill Package (Export Trip Context)

Framed as "Export trip context" in the app — no AI labeling. Produces a directory structured after Claude Code's skill pattern:

```
trkip-skill/
├── README.md          ← Setup guide for various AI tools
├── skill.md           ← System prompt: format spec + generation rules
├── context/
│   ├── trip.trkip     ← Current trip metadata
│   ├── schema.md      ← Field reference, validation rules
│   └── existing/      ← Already-planned day files (if any)
│       ├── day-1.trkip
│       └── day-2.trkip
```

#### README.md

Setup instructions for:

- **Claude Code** — add as skill directory
- **ChatGPT** — paste `skill.md` + `schema.md` as custom instructions
- **Cursor / IDE agents** — point at the directory
- **Generic** — copy-paste contents into any AI chat

#### skill.md

Contains:

- Condensed `.trkip` format spec (agent-optimized, not verbose)
- Generation rules: required fields, ID format (`slugify(name)-XXXX`), date format (ISO 8601)
- Example trip file and day file
- Output instruction: "Output complete `.trkip` file contents. One file per code block. Use the filename as the code block label."

#### Export Trigger

Button on trip overview: "Export trip context" with a ✨ icon.

1. `export-service` serializes current trip state to `.trkip` files
2. Bundles with static `skill.md` and `schema.md` templates
3. Offers: download as zip, or "Copy to clipboard" (flattened single-document for paste workflows)

---

### F1.9: Import Flow & Form Builder

#### Import Flow UI

Generic "Import" button with ✨ icon. Three-step flow:

**Step 1: Input**

- Tabbed interface: **Paste** / **Upload Files** / **Drop Folder**
- Paste: text area for raw `.trkip` content (supports multiple files separated by filename headers)
- Upload: file picker for `.trkip` files or zip
- Drop: drag-and-drop a trip folder

**Step 2: Validate & Preview**

- Validation summary banner (green = parsed, yellow = warnings, red = errors)
- Vertical timeline of days — collapsed by default showing date, title, item count, total cost
- Expand any day to see a vertical timeline with calendar-esque time blocks:
  - Hour markers on the left
  - Items as colored blocks sized proportionally to duration
  - Free time shown as dashed blocks
  - Warning items highlighted with yellow border
- Cartography theming throughout

**Step 3: Merge (when importing into existing trip)**

- Dual vertical timelines side-by-side: "Your Trip" (blue) and "Incoming" (purple)
- Shared time axis on the left
- Items as calendar blocks with proportional heights
- Tap blocks to toggle ✓ (keep) / ✗ (discard)
- Selected blocks glow with border highlight, deselected are dimmed with strikethrough
- Quick actions: "Keep all yours", "Take all incoming", "Merge all"
- Paginated per conflicting day with progress indicator (resolved / active / pending dots)

#### Form-Based `.trkip` Builder

A guided form for users who want to create `.trkip` files without knowing the format:

- Step-by-step wizard: Trip details → Add days → Add items per day
- Each field maps directly to a frontmatter field
- Optional notes textarea per item (becomes the markdown section)
- Preview panel showing the generated `.trkip` content
- Export as `.trkip` file(s) or import directly into the app

---

## Format Library Architecture

### Module Structure

```
src/lib/trkip-format/
├── index.ts                  ← public API barrel export
├── types/
│   ├── trip.ts               ← Trip, Destination interfaces
│   ├── day.ts                ← Day, Item, Location, Cost interfaces
│   └── validation.ts         ← ValidationResult, ValidationIssue
├── parser/
│   ├── frontmatter.ts        ← YAML frontmatter extraction
│   ├── trip-parser.ts        ← trip.trkip → Trip
│   ├── day-parser.ts         ← day file → Day (frontmatter + markdown sections)
│   └── folder-parser.ts      ← trip folder → TripBundle
├── serializer/
│   ├── trip-serializer.ts
│   ├── day-serializer.ts
│   └── folder-serializer.ts  ← TripBundle → Map<filename, content>
├── validator/
│   ├── rules/
│   │   ├── trip-rules.ts
│   │   ├── day-rules.ts
│   │   ├── item-rules.ts
│   │   └── folder-rules.ts   ← cross-file validation
│   └── validate.ts           ← orchestrator
├── ids/
│   └── generate-id.ts        ← slugify(name) + nanoid(4)
└── constants.ts              ← item types, common categories, required fields
```

### Public API

```typescript
// Parsing
parseTripFile(content: string): ParseResult<Trip>
parseDayFile(content: string): ParseResult<Day>
parseTripFolder(files: Map<string, string>): ParseResult<TripBundle>

// Serialization
serializeTripFile(trip: Trip): string
serializeDayFile(day: Day): string
serializeTripFolder(bundle: TripBundle): Map<string, string>

// Validation
validate(bundle: TripBundle): ValidationResult
validateTripFile(trip: Trip): ValidationResult
validateDayFile(day: Day): ValidationResult

// IDs
generateItemId(name: string): string
```

### Key Design Choices

- **`Map<string, string>` for folder I/O** — library doesn't touch the filesystem. Receives filename→content maps, returns them. App layer handles actual file reads/writes.
- **`ParseResult<T>`** — defined as:
  ```typescript
  interface ParseResult<T> {
    data: T | null // partial data returned even on errors (for preview)
    validation: ValidationResult
  }
  ```
  Parsing and validation happen together. Files with errors still return partial data for preview.
- **Immutable outputs** — all functions return new objects, never mutate inputs.
- **Single external dependency** — `yaml` npm package for YAML parsing.
- **Markdown section extraction** — regex-based `## Heading` splitting. Rules:
  - Heading match is **case-insensitive** and whitespace-normalized against item `name`
  - Duplicate headings: first match wins, validator emits a warning
  - Notes content **excludes** the `## Heading` line itself
  - Unmatched headings are preserved in a `_unmatchedSections` field on the Day object
- **`sort_order` derivation** — on import, `sort_order` is derived from array position in the frontmatter `items` array. On export, items are ordered by `sort_order`, falling back to `time_start`.
- **Import accepts both extensions** — `.trkip` and `.trkip.md` are both recognized by the import engine and folder parser.

---

## App Domain Layer

```
src/domains/trip-data/
├── services/
│   ├── import-service.ts        ← orchestrates parse → validate → store
│   ├── export-service.ts        ← orchestrates query → serialize
│   ├── merge-service.ts         ← staging, diff, resolve, apply
│   └── skill-package-service.ts ← bundles trip context + format spec
├── repositories/
│   ├── trip-repository.ts
│   ├── day-repository.ts
│   ├── item-repository.ts
│   ├── location-repository.ts
│   └── cost-repository.ts
├── stores/
│   └── import-store.ts          ← Pinia store for staging area state
├── components/
│   ├── ImportFlow.vue           ← top-level import wizard
│   ├── InputStep.vue            ← paste / upload / drop tabs
│   ├── PreviewTimeline.vue      ← vertical timeline with expandable days
│   ├── DayTimelineCard.vue      ← collapsed day card
│   ├── DayTimelineExpanded.vue  ← expanded day with time blocks
│   ├── MergeView.vue            ← dual-timeline merge UI
│   ├── TimeBlock.vue            ← individual calendar block
│   └── FormBuilder.vue          ← guided .trkip creation form
└── composables/
    └── use-merge.ts             ← merge logic reactive wrapper
```

---

## Verification Strategy

Following the BDD/TDD workflow from the project design:

### Format Library Tests (Vitest)

- **Parser tests** — valid files parse correctly, invalid files produce expected errors, partial data returned on error
- **Serializer tests** — round-trip: parse → serialize → parse produces identical output
- **Validator tests** — each error rule and warning rule has dedicated test cases
- **ID generation tests** — slug format, uniqueness, special characters handled

### Domain Layer Tests (Vitest)

- **Repository tests** — CRUD operations against wa-sqlite
- **Import service tests** — end-to-end: `.trkip` content → SQLite rows
- **Export service tests** — end-to-end: SQLite rows → `.trkip` content
- **Merge service tests** — diff generation, conflict detection, merge application
- **Round-trip tests** — import → export produces equivalent `.trkip` files

### Acceptance Tests (Cucumber.js + Playwright)

```gherkin
Feature: Import .trkip files

  Scenario: Import a valid trip folder
    Given I have a .trkip folder with 1 trip file and 3 day files
    When I import the folder via the Import flow
    Then I see a preview timeline with 3 days
    And each day shows its items as time blocks
    And I can expand any day to see the full timeline

  Scenario: Import with validation warnings
    Given I have a day file with missing coordinates
    When I validate the file
    Then I see 0 errors and 1 warning
    And the warning indicates "Missing coordinates"
    And I can still proceed with import

  Scenario: Merge with conflicting days
    Given I have an existing trip with days 1-3
    And I import new content overlapping days 2-4
    Then day 2 shows in the merge view with dual timelines
    And day 4 is auto-added as a new day
    And I can cherry-pick items from both sides

Feature: Form-based .trkip builder

  Scenario: Create a trip via the form builder
    Given I open the Form Builder
    When I fill in trip details (name, dates, destinations, currency)
    And I add a day with 2 items
    Then I see a live preview of the generated .trkip content
    And I can export it as .trkip files or import directly

Feature: Export trip context

  Scenario: Export skill package for AI planning
    Given I have a trip with 3 planned days
    When I click "Export trip context"
    Then I receive a zip containing skill.md, schema.md, trip.trkip, and 3 day files
    And the README.md includes setup instructions for Claude Code, ChatGPT, and Cursor
```

---

_Authored by: Clault KiperS 4.6_
