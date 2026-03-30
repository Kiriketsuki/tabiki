# Feature: Epic 1 — Trip Data Model & Structured Language

## Overview

**User Story**: As a trip planner, I want a structured interchange format (`.trkip`) and core data schema so that I can create, import, export, and validate trip itineraries from any source — hand-written, form-built, or AI-generated.

**Problem**: No standard, portable format exists for trip itineraries that is both machine-parseable and human-readable. Without this, the app has no data spine — no way to store trips, no way to exchange data with external tools, and no foundation for the itinerary planner, map, bookings, or budget features.

**Out of Scope**:

- Booking management (Epic 4)
- Budget tracking and currency conversion logic (Epic 5)
- Live trip mode and status transitions beyond `planning` (Epic 6)
- Cloud sync and user accounts (Epic 7)
- Sharing and collaborative editing (Epic 8)
- Tags indexing/querying (deferred to future epic)
- User preferences/profile system

---

## Success Condition

> This feature is complete when a user can create `.trkip` files (via form builder or external tool), import them into the app with validation and timeline preview, store them in SQLite, export them back losslessly, merge imported content into existing trips via a visual timeline, and export a skill package that enables any AI agent to generate valid `.trkip` files.

---

## Open Questions

| #   | Question                                                           | Raised By | Resolved |
| :-- | :----------------------------------------------------------------- | :-------- | :------- |
| 1   | None at this time — all design decisions resolved in brainstorming | —         | [x]      |

---

## Scope

### Must-Have

- **F1.1 Format specification**: Define the `.trkip` interchange format (hybrid: YAML frontmatter + markdown body). Trip folder with `trip.trkip` + `day-{n}.trkip` files. Convention-based discovery (glob + `type` field + `date` ordering). Format version field (`format_version: "1.0"`). Acceptance: a valid `.trkip` folder can be parsed by the format library into typed objects without ambiguity.

- **F1.2 Core SQLite schema**: Normalized tables for trips, destinations, days, items, locations, costs. Text primary keys (slug for trips, nanoid for others). `format_version` and `tags` (JSON string) stored for forward compat. Acceptance: migration scripts create all tables, repositories perform CRUD operations, round-trip import/export preserves all data.

- **F1.3 Import engine**: Parse `.trkip` files via format library, validate, write through domain repositories to SQLite in a single transaction. No partial imports. Acceptance: a valid `.trkip` folder imported via the service produces correct SQLite rows for all tables.

- **F1.4 Export engine**: Read through domain repositories, assemble `TripBundle`, serialize via format library. Support `.trkip` (canonical) and `.trkip.md` (Obsidian) extensions. Acceptance: exported files from a previously imported trip are equivalent to the original source files (round-trip fidelity).

- **F1.5 Obsidian compatibility**: Passive compatibility — `.trkip` files open in Obsidian without errors, frontmatter renders as Properties, markdown body renders normally. No wikilinks, Dataview, or Obsidian-specific features. `.trkip.md` extension on export for native recognition. Acceptance: a `.trkip` trip folder in an Obsidian vault opens cleanly with no console errors.

- **F1.6 Format documentation**: Comprehensive markdown spec covering file types, field references, item types/categories, ID format, validation rules, complete examples, and changelog. Lives at `docs/trkip-format.md`. Acceptance: a developer or AI agent can read the doc and produce a valid `.trkip` file without consulting source code.

- **F1.7 Validation engine**: Two-tier validation in the format library. Errors (block import): invalid YAML, missing required fields, duplicate IDs, invalid types. Warnings (show, don't block): missing coordinates, unknown categories, date gaps, `day_number`/`date` mismatch, `time_end`/`duration` inconsistency. Acceptance: every error and warning rule has a dedicated test case, and `ValidationResult` output is structured with codes, messages, file paths, and field paths.

- **F1.8 Skill package (Export trip context)**: Export a directory structured as a Claude Code skill: `README.md` (setup for Claude Code, ChatGPT, Cursor, generic), `skill.md` (format spec + generation rules), `context/` (trip data + schema reference). UI: "Export trip context" button with sparkle icon. Acceptance: exported package enables an AI agent to generate valid `.trkip` files that pass validation.

- **F1.9 Import flow & form builder**: Generic "Import" UI (sparkle icon, no AI labeling). Three-step flow: Input (paste/upload/drag-drop) -> Validate & Preview (vertical timeline with expandable calendar-esque day blocks) -> Merge (dual vertical timelines for conflict resolution with per-item cherry-picking). Plus a form-based `.trkip` builder wizard. Acceptance: user can import a multi-day trip, see timeline preview, resolve merge conflicts, and create `.trkip` files via the form builder.

### Should-Have

- Location enrichment: app geocodes missing coordinates when online and caches results back to SQLite
- Drag-and-drop reordering of items within the import preview timeline

### Nice-to-Have

- Clipboard detection: auto-detect `.trkip` content on clipboard and prompt to import
- Batch validation CLI command for validating `.trkip` folders outside the app

---

## Technical Plan

**Affected Components**:

Format library (new):

- `src/lib/trkip-format/` — pure TypeScript, zero Vue/SQLite deps
  - `types/` — Trip, Day, Item, Location, Cost, ValidationResult, ParseResult interfaces
  - `parser/` — frontmatter extraction, trip/day/folder parsers
  - `serializer/` — trip/day/folder serializers
  - `validator/rules/` — trip, day, item, folder validation rules
  - `ids/` — slug + nanoid(4) ID generation
  - `constants.ts` — item types, common categories

App domain layer (new):

- `src/domains/trip-data/`
  - `repositories/` — trip, day, item, location, cost repositories (extends F0.3 base)
  - `services/` — import, export, merge, skill-package services
  - `stores/import-store.ts` — Pinia store for staging area
  - `components/` — ImportFlow, InputStep, PreviewTimeline, DayTimelineCard, DayTimelineExpanded, MergeView, TimeBlock, FormBuilder
  - `composables/use-merge.ts` — reactive merge logic

Documentation:

- `docs/trkip-format.md` — format specification document

**Data Model Changes**:

- New tables: `trips`, `destinations`, `days`, `items`, `locations`, `costs`
- All using text PKs (slug or nanoid)
- `trips.id` = slug from frontmatter (not nanoid)
- `format_version TEXT NOT NULL` on trips and days
- `tags TEXT` (JSON array string) on trips for forward compat

**API Contracts**: N/A — offline-first app, no server API. All operations are local SQLite via repositories.

**Dependencies**:

- F0.3 (SQLite storage layer) — migration infrastructure, repository base classes
- `yaml` npm package — YAML frontmatter parsing
- `nanoid` npm package — ID generation (already in node_modules)

**Risks**:

| Risk                                                       | Likelihood | Mitigation                                                                     |
| :--------------------------------------------------------- | :--------- | :----------------------------------------------------------------------------- |
| F0.3 not complete when Epic 1 starts                       | Medium     | RepositoryBase interface contract defined in spec; Epic 1 repos can be stubbed |
| YAML parsing edge cases (multiline strings, special chars) | Low        | Use battle-tested `yaml` package; extensive parser test suite                  |
| Markdown section extraction fragility                      | Medium     | Case-insensitive matching, duplicate heading warnings, round-trip tests        |
| Large `.trkip` files (50+ day trips) performance           | Low        | Format library operates on Maps, not filesystem; lazy parsing if needed        |

---

## Acceptance Scenarios

```gherkin
Feature: .trkip Format Parsing
  As a trip planner
  I want to parse .trkip files into structured data
  So that the app can work with trip itineraries from any source

  Background:
    Given the format library is initialized

  Rule: Valid files parse into typed objects

    Scenario: Parse a valid trip file
      Given a trip.trkip with type "trip", name, slug, dates, destinations, and home_currency
      When I call parseTripFile with its content
      Then I receive a Trip object with all fields populated
      And validation has zero errors and zero warnings

    Scenario: Parse a valid day file with items
      Given a day file with type "day", date, day_number, and 3 items in the items array
      And the markdown body has matching ## Heading sections for each item
      When I call parseDayFile with its content
      Then I receive a Day object with 3 items, each with their notes populated
      And validation has zero errors

    Scenario: Parse a trip folder via convention-based discovery
      Given a folder with 1 trip.trkip and 3 day files ordered by date
      When I call parseTripFolder with the filename-to-content map
      Then I receive a TripBundle with the trip and 3 days in date order
      And files without type "trip" or "day" are ignored with a warning

  Rule: Invalid files produce structured errors

    Scenario: Reject a file with invalid YAML
      Given a .trkip file with malformed YAML frontmatter
      When I parse it
      Then validation contains an error with code "INVALID_YAML"
      And data is null

    Scenario: Reject a day file missing required date
      Given a day file with type "day" but no date field
      When I parse it
      Then validation contains an error with code "MISSING_DATE"
      And partial data is still returned for preview

    Scenario: Warn on missing coordinates
      Given a day file with an item whose location has name but no lat/lng
      When I validate it
      Then validation contains a warning with code "MISSING_COORDINATES"
      And valid is true (warnings don't block)

    Scenario: Warn on time_end/duration inconsistency
      Given an item with time_start "09:00", time_end "10:30", and duration 60
      When I validate it
      Then validation contains a warning with code "TIME_DURATION_MISMATCH"

Feature: Import .trkip Files
  As a trip planner
  I want to import .trkip files into the app
  So that I can use itineraries created externally

  Rule: Import creates correct SQLite records

    Scenario: Import a valid trip folder
      Given I have a .trkip folder with 1 trip file and 3 day files
      When I import the folder via the Import flow
      Then I see a preview timeline with 3 days
      And each day shows its items as time blocks
      And I can expand any day to see the full timeline
      And confirming creates trips, days, items, locations, and costs rows in SQLite

    Scenario: Import with validation warnings proceeds
      Given I have a day file with missing coordinates
      When I validate the file
      Then I see 0 errors and 1 warning
      And the warning indicates "Missing coordinates"
      And I can still proceed with import

    Scenario: Import is atomic — no partial writes
      Given I have a trip folder where day-2 has a duplicate item ID error
      When I attempt to import
      Then the import is blocked
      And no rows are written to any SQLite table

  Rule: Merge handles overlapping days

    Scenario: Merge with conflicting days
      Given I have an existing trip with days 1-3
      And I import new content overlapping days 2-4
      Then day 2 shows in the merge view with dual timelines
      And day 4 is auto-added as a new day
      And I can cherry-pick items from both sides

    Scenario: Non-conflicting days auto-add
      Given I have an existing trip with days 1-2
      And I import content for days 3-4 only
      Then days 3-4 are added directly without showing the merge UI

Feature: Export .trkip Files
  As a trip planner
  I want to export my trip as .trkip files
  So that I can share it or edit it externally

  Rule: Export produces valid, round-trip-safe files

    Scenario: Export and re-import produces identical data
      Given I have a trip stored in SQLite with 3 days and 10 items
      When I export to .trkip format
      And I re-import the exported files
      Then the re-imported data matches the original exactly

    Scenario: Obsidian export uses .trkip.md extension
      Given I export a trip with "for Obsidian" option
      Then all output files have .trkip.md extension
      And the content is identical to .trkip export

Feature: Form-Based .trkip Builder
  As a trip planner
  I want to create .trkip files through a guided form
  So that I don't need to know the YAML format

  Rule: Form produces valid .trkip output

    Scenario: Create a trip via the form builder
      Given I open the Form Builder
      When I fill in trip details (name, dates, destinations, currency)
      And I add a day with 2 items including times and locations
      Then I see a live preview of the generated .trkip content
      And I can export as .trkip files or import directly into the app
      And the generated files pass validation with zero errors

Feature: Export Trip Context (Skill Package)
  As a trip planner
  I want to export my trip context for use with AI tools
  So that an AI can generate additional itinerary days

  Rule: Package contains everything an agent needs

    Scenario: Export skill package
      Given I have a trip with 3 planned days
      When I click "Export trip context"
      Then I receive a zip containing skill.md, schema.md, README.md, trip.trkip, and 3 day files
      And the README.md includes setup instructions for Claude Code, ChatGPT, and Cursor
      And an AI agent using skill.md can generate a valid day-4.trkip
```

---

## Task Breakdown

| ID   | Task                                                                                          | Priority | Dependencies     | Status  |
| :--- | :-------------------------------------------------------------------------------------------- | :------- | :--------------- | :------ |
| T1   | Define TypeScript interfaces (Trip, Day, Item, Location, Cost, ParseResult, ValidationResult) | High     | None             | pending |
| T1.1 | Implement ID generation (slugify + nanoid)                                                    | High     | None             | pending |
| T1.2 | Implement constants (item types, common categories, required fields)                          | High     | None             | pending |
| T2   | Implement YAML frontmatter parser                                                             | High     | T1               | pending |
| T2.1 | Implement trip file parser                                                                    | High     | T1, T2           | pending |
| T2.2 | Implement day file parser (frontmatter + markdown section extraction)                         | High     | T1, T2           | pending |
| T2.3 | Implement folder parser (convention-based discovery)                                          | High     | T2.1, T2.2       | pending |
| T3   | Implement trip file serializer                                                                | High     | T1               | pending |
| T3.1 | Implement day file serializer                                                                 | High     | T1               | pending |
| T3.2 | Implement folder serializer                                                                   | High     | T3, T3.1         | pending |
| T4   | Implement validation rules (trip, day, item, folder)                                          | High     | T1               | pending |
| T4.1 | Implement validation orchestrator                                                             | High     | T4               | pending |
| T5   | Write SQLite migration scripts (all 6 tables)                                                 | High     | F0.3             | pending |
| T5.1 | Implement repositories (trip, day, item, location, cost)                                      | High     | T5, F0.3         | pending |
| T6   | Implement import service (parse -> validate -> store)                                         | High     | T2.3, T4.1, T5.1 | pending |
| T6.1 | Implement export service (query -> serialize)                                                 | High     | T3.2, T5.1       | pending |
| T6.2 | Implement merge service (stage, diff, resolve, apply)                                         | High     | T6               | pending |
| T7   | Write format documentation (`docs/trkip-format.md`)                                           | Med      | T1, T4           | pending |
| T8   | Build Import flow UI — InputStep (paste/upload/drop)                                          | Med      | T6               | pending |
| T8.1 | Build PreviewTimeline + DayTimelineCard/Expanded + TimeBlock                                  | Med      | T8               | pending |
| T8.2 | Build MergeView (dual timeline)                                                               | Med      | T6.2, T8.1       | pending |
| T8.3 | Build FormBuilder wizard                                                                      | Med      | T3.2, T4.1       | pending |
| T9   | Implement skill package service + export UI                                                   | Med      | T6.1, T7         | pending |
| T10  | Obsidian compatibility testing                                                                | Low      | T6.1             | pending |
| T11  | Round-trip integration tests (import -> export -> reimport)                                   | High     | T6, T6.1         | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI (Vitest + Cucumber.js)
- [ ] Round-trip test: import -> export -> reimport produces identical data
- [ ] Validation engine covers all error and warning rules with dedicated tests
- [ ] Format library has zero Vue/SQLite dependencies (pure TypeScript)
- [ ] Import is atomic — failed imports leave no partial data in SQLite
- [ ] Merge UI correctly resolves overlapping days with per-item cherry-picking
- [ ] Exported skill package enables AI agents to generate valid `.trkip` files
- [ ] Format documentation is complete and self-sufficient
- [ ] No regressions on Epic 0 foundation features
- [ ] Code coverage >= 80% on format library and domain services

---

## References

- Design spec: `docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md`
- Parent project design: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md`
- Branch: `epic/2-epic-trip-data-model-structured-language`

---

_Authored by: Clault KiperS 4.6_
