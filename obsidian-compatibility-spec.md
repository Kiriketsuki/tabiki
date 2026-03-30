# Feature: Obsidian Compatibility

## Overview

**User Story**: As a traveller who uses Obsidian, I want exported `.trkip.md` files to open cleanly in my vault so that I can browse trip data alongside my other notes.

**Problem**: Raw `.trkip` files may contain YAML edge cases (unquoted colons, bare dates, null arrays) that Obsidian's parser chokes on, causing broken Properties panels or rendering errors. As the format evolves and user-generated content enters custom fields, these edge cases will multiply.

**Out of Scope**: No `[[wikilinks]]`, no Dataview inline fields, no tag population, no `cssclass` frontmatter, no Obsidian plugins required, no Obsidian-specific enrichment of any kind. The `.trkip` canonical format is unchanged; only the `.trkip.md` export path gains a compliance layer.

---

## Success Condition

> This feature is complete when every `.trkip.md` file produced by `ExportService` with `md: true` passes all six compliance rules and opens in Obsidian with frontmatter rendering correctly in the Properties panel.

---

## Open Questions

| #   | Question | Raised By | Resolved |
| :-- | :------- | :-------- | :------- |
| -   | None     | -         | -        |

---

## Scope

### Must-Have

- **valid-yaml**: Frontmatter parses without error, no duplicate keys, no tab indentation. [Done when: compliance function detects and reports unparseable YAML]
- **quoted-special-chars**: String values containing `: # [ ] { }` are properly quoted. [Done when: unquoted special-char strings are auto-wrapped in double quotes with warning]
- **date-as-string**: Date values are quoted strings, not bare YAML dates. [Done when: bare date values like `2026-04-10` are wrapped in quotes with warning]
- **empty-array**: `tags: []` not `tags:` (null). [Done when: bare `tags:` with no value is replaced with `tags: []` with warning]
- **safe-filename**: No characters invalid on Windows/macOS (`<>:"/\|?*`) in filenames. [Done when: unsafe characters are replaced with `-` with warning]
- **no-raw-html**: Markdown body contains no raw HTML tags. [Done when: raw HTML tags are stripped from body with warning]
- **Fix-and-warn strategy**: Compliance layer auto-sanitizes and emits warnings; never blocks export.
- **ExportService integration**: Compliance runs automatically when `md: true`; skipped otherwise.

### Should-Have

- None.

### Nice-to-Have

- None.

---

## Technical Plan

**Affected Components**:

- `src/lib/trkip-format/obsidian/compliance.ts` (new) — compliance rules and `sanitizeForObsidian()`
- `src/lib/trkip-format/index.ts` — re-export compliance public API
- `src/domains/trip-data/services/export-service.ts` — integrate compliance call after `.trkip.md` rename (lines 31-38)
- `src/domains/trip-data/types/export-types.ts` — add `complianceWarnings` to `ExportResult`
- `tests/unit/lib/trkip-format/obsidian/compliance.test.ts` (new) — unit tests per rule
- `tests/unit/domains/trip-data/export-service.test.ts` — integration assertions

**Data Model Changes**:

- None. No schema or migration changes.

**API Contracts**:

```typescript
// src/lib/trkip-format/obsidian/compliance.ts

export interface ComplianceWarning {
  readonly file: string
  readonly field: string
  readonly rule:
    | 'valid-yaml'
    | 'quoted-special-chars'
    | 'date-as-string'
    | 'empty-array'
    | 'safe-filename'
    | 'no-raw-html'
  readonly original: string
  readonly sanitized: string
}

export interface ComplianceResult {
  readonly files: ReadonlyMap<string, string>
  readonly warnings: readonly ComplianceWarning[]
}

export function sanitizeForObsidian(
  files: ReadonlyMap<string, string>,
): ComplianceResult
```

```typescript
// Addition to ExportResult in export-types.ts

export interface ExportResult {
  // ... existing fields ...
  readonly complianceWarnings?: readonly ComplianceWarning[]
}
```

**Dependencies**: F1.4 export engine (merged).

**Risks**:
| Risk | Likelihood | Mitigation |
|:-----|:-----------|:-----------|
| YAML library quotes values differently than Obsidian expects | Low | Test against Obsidian's actual parser behavior; pin expected output in snapshot tests |
| Filename sanitization changes file keys that downstream code relies on | Low | Sanitize only in the `.trkip.md` output map, never in canonical `.trkip` keys |
| Stripping HTML removes intentional markdown (e.g., `<details>` blocks) | Medium | Scope rule to dangerous tags (`<script>`, `<style>`, `<iframe>`) rather than all HTML |

---

## Acceptance Scenarios

```gherkin
Feature: Obsidian Compatibility
  As a traveller who uses Obsidian
  I want exported .trkip.md files to open cleanly in my vault
  So that I can browse trip data alongside my other notes

  Background:
    Given a valid trip with 2 days and 3 items exists in the database

  Rule: Exported files must have valid YAML frontmatter

    Scenario: Clean trip exports without compliance warnings
      When I export the trip with md: true
      Then the compliance result has zero warnings
      And every file's frontmatter parses as valid YAML

    Scenario: Unquoted special characters are auto-sanitized
      Given an item name contains "Lunch: Ramen @ Shibuya #1"
      When I export the trip with md: true
      Then the item name is wrapped in double quotes in the output
      And a "quoted-special-chars" warning is emitted

    Scenario: Bare dates are quoted
      Given a trip with start_date value not wrapped in quotes
      When the compliance layer processes the file
      Then the date value is wrapped in quotes
      And a "date-as-string" warning is emitted

    Scenario: Null tags become empty array
      Given a trip frontmatter has "tags:" with no value
      When the compliance layer processes the file
      Then the output contains "tags: []"
      And an "empty-array" warning is emitted

  Rule: Filenames must be cross-platform safe

    Scenario: Unsafe characters in filenames are replaced
      Given an exported file has a name containing ":"
      When the compliance layer processes the files
      Then the ":" is replaced with "-"
      And a "safe-filename" warning is emitted

  Rule: Markdown body must not contain raw HTML

    Scenario: Raw HTML tags are stripped from body
      Given a day note body contains "<script>alert('x')</script>"
      When the compliance layer processes the file
      Then the HTML tags are removed from the body
      And a "no-raw-html" warning is emitted

  Rule: Compliance integrates with export pipeline

    Scenario: ExportService applies compliance when md is true
      When I export the trip with md: true
      Then the returned files have been sanitized
      And any compliance warnings appear in the ExportResult

    Scenario: ExportService skips compliance when md is false
      When I export the trip without md option
      Then no compliance processing occurs
```

---

## Task Breakdown

| ID  | Task                                                                             | Priority | Dependencies | Status  |
| :-- | :------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1  | Define `ComplianceResult`, `ComplianceWarning` types in `obsidian/compliance.ts` | High     | None         | pending |
| T2  | Implement `sanitizeForObsidian()` scaffold + valid-yaml rule                     | High     | T1           | pending |
| T3  | Implement quoted-special-chars rule                                              | High     | T1           | pending |
| T4  | Implement date-as-string rule                                                    | High     | T1           | pending |
| T5  | Implement empty-array rule                                                       | High     | T1           | pending |
| T6  | Implement safe-filename rule                                                     | High     | T1           | pending |
| T7  | Implement no-raw-html rule                                                       | High     | T1           | pending |
| T8  | Integrate `sanitizeForObsidian()` into ExportService (`md: true` path)           | High     | T2-T7        | pending |
| T9  | Add `complianceWarnings` to `ExportResult` type                                  | High     | T1, T8       | pending |
| T10 | Unit tests -- one per rule (clean input + dirty input)                           | High     | T2-T7        | pending |
| T11 | Integration test -- roundtrip export with compliance                             | Med      | T8           | pending |
| T12 | Export compliance public API from `trkip-format/index.ts`                        | Med      | T2-T7        | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on existing export-service tests (10 passing)
- [ ] `sanitizeForObsidian()` has unit coverage for all 6 rules (clean + dirty = 12+ test cases)
- [ ] Roundtrip integration test passes: export `md: true` -> compliance -> zero warnings for well-formed data
- [ ] `complianceWarnings` field present on `ExportResult` when `md: true`

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (F1.5 row)
- F1.4 export engine: `src/domains/trip-data/services/export-service.ts`
- Format library: `src/lib/trkip-format/`
- GitHub issue: #104

---

_Authored by: Clault KiperS 4.6_
