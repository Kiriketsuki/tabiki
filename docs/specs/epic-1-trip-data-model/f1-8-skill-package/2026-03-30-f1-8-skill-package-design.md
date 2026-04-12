# Feature: Skill Package (Export Trip Context)

## Overview

**User Story**: As a trip planner, I want to export my trip as a portable AI skill package so that any AI tool (Claude Code, ChatGPT, Cursor, or others) can generate valid `.trkip` day files for my trip.

**Problem**: Users have no way to give an AI assistant the context it needs to produce valid `.trkip` itineraries — the format spec, their trip data, and what's already been planned. Without this, AI-generated output requires manual correction or fails validation entirely.

**Out of Scope**:

- Direct integrations with AI platforms (no API calls to OpenAI, Anthropic, etc.)
- User preferences/profile system (deferred to a future epic)
- UI components for the export trigger (button wiring is a separate task)
- Filtering which days to include (all existing days are always included)

---

## Success Condition

> This feature is complete when a user can export a skill package from any trip, and an AI agent using that package generates `.trkip` files that pass the validation engine without errors.

---

## Open Questions

| #   | Question | Raised By | Resolved |
| :-- | :------- | :-------- | :------- |
| —   | None     | —         | —        |

---

## Scope

### Must-Have

- **Complete package generation**: Package contains `README.md`, `skill.md`, `context/schema.md`, `context/trip.trkip`, and all existing day files under `context/existing/` — acceptance: all files present in output map
- **Self-contained skill.md**: Contains role instruction, condensed format rules, minimal example, trip context inline, existing days summary, and optional user request section — acceptance: an AI agent can generate a valid day file from `skill.md` alone
- **Cheatsheet as schema.md**: `context/schema.md` is the F1.6 cheatsheet copied verbatim — acceptance: byte-identical to source
- **Zip download**: Package downloadable as a zip with `trkip-skill/` as root folder — acceptance: zip contains all package files, triggers browser download
- **Clipboard copy (flattened)**: All files concatenated with `======== FILE: [path] ========` delimiters — acceptance: pasting into a chat window preserves all file content with clear boundaries
- **User prompt in skill.md**: Optional free-text prompt embedded as a "User Request" section at the end of `skill.md` — acceptance: section present when prompt given, absent when not
- **Valid trip context files**: Exported `trip.trkip` and day files parse and validate cleanly through the import engine — acceptance: round-trip test passes

### Should-Have

- (none)

### Nice-to-Have

- (none)

---

## Technical Plan

**Affected Components**:

| File                                                      | Action | Purpose                                            |
| :-------------------------------------------------------- | :----- | :------------------------------------------------- |
| `src/domains/trip-data/services/skill-package-service.ts` | New    | Orchestrator: full pipeline from slug to package   |
| `src/domains/trip-data/templates/skill-template.ts`       | New    | Pure function: generates `skill.md` content        |
| `src/domains/trip-data/templates/readme-template.ts`      | New    | Pure function: generates `README.md` content       |
| `src/domains/trip-data/templates/clipboard-template.ts`   | New    | Pure function: flattens file map to delimited text |
| `src/domains/trip-data/stores/skill-package-store.ts`     | New    | Pinia store with phase-based state machine         |

**Reused Components**:

| File                                               | What's reused                                                         |
| :------------------------------------------------- | :-------------------------------------------------------------------- |
| `src/domains/trip-data/services/export-service.ts` | `exportTrip()` — produces `ExportResult` with trip.trkip + day files  |
| `src/domains/trip-data/adapters/zip-adapter.ts`    | `exportToZip()` / `downloadZip()` — zip creation and browser download |
| `docs/trkip-format-cheatsheet.md`                  | Imported via Vite `?raw` as `schema.md` content                       |

**Data Model Changes**: None — no new database tables or fields.

**API Contracts**: N/A — entirely client-side, no network calls.

**Dependencies**:

- F1.4 Export Engine (ExportService, zip adapter)
- F1.6 Format Documentation (cheatsheet file)

**Architecture**:

```
SkillPackageService.buildPackage(slug, userPrompt?)
  │
  ├─ findWithEverything(slug) → FullTrip
  ├─ ExportService.exportTrip(slug) → ExportResult
  │    └─ files: Map<string, string>  (trip.trkip, day-*.trkip)
  ├─ generateSkillMd(FullTrip, userPrompt?) → string
  ├─ generateReadmeMd(tripName) → string
  ├─ cheatsheet content (static import) → string
  │
  └─ Assemble → SkillPackageResult
       └─ files: ReadonlyMap<string, string>
            ├─ README.md
            ├─ skill.md
            ├─ context/schema.md
            ├─ context/trip.trkip
            └─ context/existing/day-*.trkip
```

**SkillPackageResult type**:

```typescript
interface SkillPackageResult {
  readonly files: ReadonlyMap<string, string>
  readonly tripSlug: string
  readonly tripName: string
  readonly exportedAt: string // ISO timestamp
  readonly dayCount: number
  readonly itemCount: number
}
```

**Store phases**: `idle → building → complete → error`

**Store actions**:

- `buildPackage(slug, userPrompt?)` — calls service, stores result
- `downloadAsZip()` — reuses zip adapter with `trkip-skill/` root folder
- `copyToClipboard()` — calls `flattenForClipboard()`, writes to `navigator.clipboard.writeText()`
- `reset()` — back to `idle`

**skill.md structure** (top to bottom):

1. Role instruction — "You are a trip planning assistant. Generate .trkip day files."
2. Format rules — condensed generation rules (required fields, ID format, date/time formats, cost in minor units)
3. Minimal example — one trip file + one day file with 2-3 items
4. Trip context — current trip metadata serialized inline (name, dates, destinations, currency)
5. Existing days summary — for each planned day: date, title, item count, item names
6. User request — free-text prompt (omitted if not provided)

**Clipboard format**:

```
======== FILE: README.md ========

[content]

======== FILE: skill.md ========

[content]

...
```

**Edge Cases**:

- Trip with zero days: valid package, `context/existing/` empty, skill.md says "No days planned yet"
- Trip with no destinations: valid, destinations section is empty list
- Very long user prompt: no truncation, passed through as-is
- Special characters in trip name: no transformation needed (already validated by trip domain)

**Error Handling**:

- Trip not found (`findWithEverything` returns null): throw, store transitions to `error`
- Export service failure: throw, store catches
- Clipboard API unavailable: catch rejection, surface in store `error` state
- Cheatsheet missing at build time: Vite `?raw` import fails at build, not runtime

**Risks**:

| Risk                                                 | Likelihood | Mitigation                                                                        |
| :--------------------------------------------------- | :--------- | :-------------------------------------------------------------------------------- |
| Cheatsheet format changes break skill.md assumptions | Low        | Cheatsheet is a stable F1.6 deliverable; skill.md references it, doesn't parse it |
| Large trips produce huge clipboard text              | Low        | No cap — user's AI tool context limit is their concern, not ours                  |

---

## Acceptance Scenarios

```gherkin
Feature: Skill Package Export
  As a trip planner
  I want to export my trip as an AI skill package
  So that any AI tool can generate valid .trkip day files for my trip

  Background:
    Given a trip "japan-spring-2026" exists with 3 destinations
    And the trip has 5 planned days with items

  Rule: Package contains all required files

    Scenario: Export produces complete skill package
      When I export the skill package for "japan-spring-2026"
      Then the package contains "README.md"
      And the package contains "skill.md"
      And the package contains "context/schema.md"
      And the package contains "context/trip.trkip"
      And the package contains 5 files under "context/existing/"

  Rule: skill.md is a self-contained agent prompt

    Scenario: skill.md includes format rules and trip context
      When I export the skill package for "japan-spring-2026"
      Then "skill.md" contains a role instruction section
      And "skill.md" contains format generation rules
      And "skill.md" contains a minimal example trip and day file
      And "skill.md" contains the trip metadata inline
      And "skill.md" contains a summary of all 5 existing days

    Scenario: skill.md includes user prompt when provided
      When I export the skill package with prompt "Plan days 6-8, focus on food"
      Then "skill.md" contains a "User Request" section
      And the section includes "Plan days 6-8, focus on food"

    Scenario: skill.md omits user request section when no prompt given
      When I export the skill package without a prompt
      Then "skill.md" does not contain a "User Request" section

  Rule: schema.md is the format cheatsheet

    Scenario: schema.md matches the F1.6 cheatsheet
      When I export the skill package
      Then "context/schema.md" is identical to the .trkip format cheatsheet

  Rule: Trip context files are valid .trkip

    Scenario: Exported trip and day files parse cleanly
      When I export the skill package for "japan-spring-2026"
      And I parse "context/trip.trkip" through the import engine
      And I parse each file under "context/existing/" through the import engine
      Then all files pass validation without errors

  Rule: Zip download bundles the package

    Scenario: Download as zip
      When I export and download the skill package as zip
      Then a zip file is downloaded named "trkip-skill.zip"
      And the zip contains all package files under "trkip-skill/"

  Rule: Clipboard copies flattened text

    Scenario: Copy to clipboard produces delimited text
      When I export and copy the skill package to clipboard
      Then the clipboard contains all file contents
      And each file is delimited by "======== FILE: [path] ========"

    Scenario: Clipboard fails gracefully when API unavailable
      Given the clipboard API is unavailable
      When I attempt to copy the skill package to clipboard
      Then an error message is shown to the user

  Rule: Edge cases

    Scenario: Trip with no planned days
      Given a trip "empty-trip" exists with 0 planned days
      When I export the skill package for "empty-trip"
      Then the package contains no files under "context/existing/"
      And "skill.md" indicates no days are planned yet
```

---

## Task Breakdown

| ID   | Task                                               | Priority | Dependencies | Status  |
| :--- | :------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Skill.md template function (`generateSkillMd`)     | High     | None         | pending |
| T1.1 | Unit tests for skill template                      | High     | T1           | pending |
| T2   | README.md template function (`generateReadmeMd`)   | High     | None         | pending |
| T2.1 | Unit tests for README template                     | High     | T2           | pending |
| T3   | Clipboard flattener (`flattenForClipboard`)        | High     | None         | pending |
| T3.1 | Unit tests for clipboard flattener                 | High     | T3           | pending |
| T4   | SkillPackageService (orchestrator)                 | High     | T1, T2       | pending |
| T4.1 | Unit tests for service (mock export engine)        | High     | T4           | pending |
| T5   | Integration test: round-trip through import engine | Med      | T4           | pending |
| T6   | Pinia store (`useSkillPackageStore`)               | High     | T4, T3       | pending |
| T6.1 | Unit tests for store phase transitions             | High     | T6           | pending |
| T7   | BDD step definitions for acceptance scenarios      | Med      | T4, T6       | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on export engine (F1.4) or validation engine (F1.7)
- [ ] Exported trip context files pass validation round-trip
- [ ] Clipboard flattener delimiter does not collide with YAML frontmatter
- [ ] Cheatsheet is byte-identical to `docs/trkip-format-cheatsheet.md`

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (F1.8 row)
- Epic 1 design: `docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md`
- Format spec: `docs/trkip-format.md`
- Format cheatsheet: `docs/trkip-format-cheatsheet.md`
- Export engine: `src/domains/trip-data/services/export-service.ts`
- Zip adapter: `src/domains/trip-data/adapters/zip-adapter.ts`
- GitHub issue: #110

---

_Authored by: Clault KiperS 4.6_
