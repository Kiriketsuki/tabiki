# Feature: F1.6 Format Documentation

## Overview

**User Story**: As a developer or AI agent, I want a comprehensive .trkip format reference so that I can produce valid .trkip files without reading source code.

**Problem**: The format spec lives only in TypeScript types and parser logic — there is no standalone document that describes the .trkip format for external consumers. AI agents (F1.8) and third-party tools cannot generate valid files without reverse-engineering the codebase.

**Out of Scope**: Obsidian compatibility layer (.trkip.md export variant), implementation guides, UI documentation, internal API reference.

---

## Success Condition

> This feature is complete when a developer or AI agent can produce a valid, parseable .trkip trip folder using only `docs/trkip-format.md` as reference — without consulting source code.

---

## Open Questions

| #   | Question                                                          | Raised By | Resolved                             |
| :-- | :---------------------------------------------------------------- | :-------- | :----------------------------------- |
| 1   | Will F1.7 Validation Engine change any existing validation rules? | Spec      | [ ] — flagged in doc; F1.7 to update |

---

## Scope

### Must-Have

- Full spec at `docs/trkip-format.md` with 11 sections (Overview, Folder Structure, Trip File Reference, Day File Reference, Item Types & Categories, ID Format, Currencies, Validation Rules, Forward Compatibility, Examples, Changelog): a developer or AI agent can produce valid .trkip files from this document alone
- Cheatsheet at `docs/trkip-format-cheatsheet.md` (1-2 pages, compact tables, no prose): quick lookup of required fields, types, and constraints
- TOC with anchor links in the full spec for jumpability
- Validation rules section flagged with "may evolve with F1.7" notice
- Minimal examples (fewest fields to be valid) for both trip and day files
- Realistic multi-day example (2-3 days, mixed item types, costs, locations)
- Changelog section with 1.0 initial entry

### Should-Have

- None identified.

### Nice-to-Have

- None identified.

---

## Technical Plan

**Affected Components**: `docs/` directory only — two new markdown files. No code changes.

**Data Model Changes**: None.

**API Contracts**: N/A.

**Dependencies**:

- F1.1 (format spec) — merged, provides all type definitions and parser logic
- F1.7 (validation engine) — not yet merged; current validation rules documented as-is with flag

**Content Sources** (read-only, for authoring reference):

- `src/lib/trkip-format/types/trip.ts` — Trip, Destination, TripStatus
- `src/lib/trkip-format/types/day.ts` — Day, Item, ItemType, Location, Cost
- `src/lib/trkip-format/types/common.ts` — ParseResult, ValidationResult, ValidationIssue, TripFolder
- `src/lib/trkip-format/constants.ts` — ITEM_TYPES, TRIP_STATUSES, COMMON_CURRENCIES, COMMON_CATEGORIES
- `src/lib/trkip-format/ids/generate-id.ts` — slugify(), generateTripSlug(), generateItemId()
- `src/lib/trkip-format/validation/validate.ts` — all validation rules
- `tests/unit/lib/trkip-format/` — test fixtures and examples

**Risks**:

| Risk                                          | Likelihood | Mitigation                                                                                       |
| :-------------------------------------------- | :--------- | :----------------------------------------------------------------------------------------------- |
| F1.7 changes validation rules after doc ships | Medium     | Flag section in doc; add note to F1.7 spec to update trkip-format.md                             |
| Doc drifts from code over time                | Low        | Acceptance scenario requires round-trip validation; future PRs touching format should update doc |

---

## Acceptance Scenarios

```gherkin
Feature: F1.6 Format Documentation
  As a developer or AI agent
  I want a comprehensive .trkip format reference
  So that I can produce valid .trkip files without reading source code

  Rule: Full spec covers all format aspects

    Scenario: Full spec file exists with all required sections
      Given the feature branch is merged
      When I open docs/trkip-format.md
      Then it contains a table of contents with anchor links
      And it contains all 11 sections: Overview, Folder Structure, Trip File Reference, Day File Reference, Item Types & Categories, ID Format, Currencies, Validation Rules, Forward Compatibility, Examples, Changelog

    Scenario: Trip file reference is complete
      Given I open the Trip File Reference section
      Then every field from the Trip interface is documented in a table
      And each row includes: field name, type, required/optional, description, constraints
      And the Destination sub-object has its own table
      And TripStatus enum values are listed

    Scenario: Day file reference is complete
      Given I open the Day File Reference section
      Then every field from the Day interface is documented in a table
      And Item, Location, and Cost sub-objects each have their own table

    Scenario: Validation rules are documented with flag
      Given I open the Validation Rules section
      Then rules are grouped into tables by category (trip errors, day errors, item errors, warnings)
      And each table row includes: field, rule description, severity
      And the section contains a notice that rules may evolve with F1.7

  Rule: Cheatsheet provides quick reference

    Scenario: Cheatsheet exists as a separate file
      Given the feature branch is merged
      When I open docs/trkip-format-cheatsheet.md
      Then it contains compact tables for: folder layout, trip required fields, day required fields, item required fields, item types, ID formats
      And it contains minimal valid trip and day YAML examples
      And the total length is under 120 lines

  Rule: Examples enable valid file production

    Scenario: Minimal examples parse without errors
      Given the minimal trip example from the Examples section
      And the minimal day example from the Examples section
      When I save them as .trkip files and run parseFolder()
      Then the result contains zero validation errors

    Scenario: Realistic example parses without errors
      Given the realistic multi-day example from the Examples section
      When I save all files as a .trkip folder and run parseFolder()
      Then the result contains zero validation errors
      And the trip has 2-3 days with mixed item types

  Rule: Changelog tracks format versions

    Scenario: Changelog has initial entry
      Given I open the Changelog section
      Then it contains a 1.0 entry with a date and summary
```

---

## Task Breakdown

| ID  | Task                                                                                            | Priority | Dependencies | Status  |
| :-- | :---------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1  | Write `docs/trkip-format.md` sections 1-6 (Overview through ID Format)                          | High     | None         | pending |
| T2  | Write `docs/trkip-format.md` sections 7-9 (Currencies, Validation Rules, Forward Compatibility) | High     | None         | pending |
| T3  | Write `docs/trkip-format.md` sections 10-11 (Examples, Changelog)                               | High     | T1, T2       | pending |
| T4  | Write `docs/trkip-format-cheatsheet.md`                                                         | High     | T1           | pending |
| T5  | Validate examples parse cleanly against existing parseFolder()                                  | High     | T3           | pending |
| T6  | Remove old FEATURE_SPEC.md from branch root                                                     | Low      | None         | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass
- [ ] `docs/trkip-format.md` exists with all 11 sections and TOC
- [ ] `docs/trkip-format-cheatsheet.md` exists under 120 lines
- [ ] Minimal and realistic YAML examples parse without errors via parseFolder()
- [ ] Validation rules section carries "may evolve with F1.7" flag
- [ ] F1.7 spec (issue #107 / PR #111) updated with note to refresh format doc on merge

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (F1.6 section)
- Issue: #106
- PR: #109
- F1.1 format source: `src/lib/trkip-format/`
- F1.7 validation engine: PR #111

---

_Authored by: Clault KiperS 4.6_
