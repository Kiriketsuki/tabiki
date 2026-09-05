# Feature: New Trip Flow — Radial FAB + Fresh-Trip Empty State

**Epic**: 10 — Full Flow Stabilization (branch `epic/10-full-flow-stabilization`, PR #146)
**Feature ID**: F10.2
**Status**: Implemented; the empty-state checklist was superseded by F10.3 guided planning.

> This is the original approved design record. For current behavior and
> acceptance, use `2026-04-13-f10-2-happy-path-walkthrough.md` and the F10.3
> design.
> **Target spec path (post-approval)**: `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-new-trip-flow-design.md`

---

## Context

Tapping the `+` FAB in `AppShell.vue` today auto-creates a blank trip (random UUID slug, name `"New Trip"`, `start_date === end_date === today`) and routes straight to `TripDetailView`. Two problems result:

1. **No import affordance.** `/import` exists and works (`src/domains/trip-data/views/ImportView.vue`), but nothing in the shell links to it — the FAB is the only create surface.
2. **The landed trip detail is visually broken.** `MapLayerControl` renders expanded by default (22rem wide, top-right), overlapping the `Field Journal` banner (top-left); `CompassRosette` sits at the same top-right anchor so it's hidden behind the tools panel; `SheetPlanTab` renders nothing useful when `days.length === 0`.

This feature replaces the one-tap auto-create with an explicit intent surface (radial fan menu: New vs Import) and gives a freshly-created trip a sensible landing layout.

---

## Overview

**User Story**: As a trip planner, I want to choose between starting a new trip and importing one when I tap `+`, and I want a brand-new trip to land on a layout that tells me what to do next — so I'm never dropped onto a broken, empty screen.

**Problem**: The `+` FAB auto-creates a blank trip and routes to a trip-detail screen whose overlays collide (MapLayerControl vs banner vs rosette) and whose Plan tab has no empty state. There is no path to the existing Import flow.

**Out of Scope**:

- Changing the `.trkip` import pipeline itself (already shipped)
- Redesigning `MapLayerControl`'s expanded form
- Template/duplication/AI-draft trip creation (future slices on the same radial)
- Map rendering or performance work

---

## Success Condition

> This feature is complete when tapping `+` opens a two-option radial fan (New / Import), "New" routes through a name + date modal before landing the user on a trip-detail screen whose `MapLayerControl` is collapsed to a pill, whose compass sits bottom-right, and whose Plan tab shows a 3-step onboarding card while `days.length === 0`.

---

## Approved Design Summary (from brainstorm)

### Radial FAB

- `+` rotates 135° into `×` on open (280ms cubic-bezier)
- Semicircle fans above the FAB via `conic-gradient` mask driven by `@property --sweep` animating `0deg → 180deg` over 420ms; **same timing on close** (no opacity fade)
- Two slices divided by a thin ink `divider` line above the FAB
- Labels + glyphs follow the outer arc via SVG `textPath` with inline `<tspan>`: left `+ NEW TRIP`, right `IMPORT ↑`
- SVG viewBox `140 × 70`, outer radius 70, label arc radius 52
- Tap left half → open `NewTripModal` (name + start/end date); on submit, create trip and route `/trips/:slug`
- Tap right half → `router.push('/import')`
- Tap `×` → close; tap outside → close
- Extensible: more slices = more future options (Duplicate, From template, AI-draft)

### Fresh-trip empty state

- `MapLayerControl` defaults to **collapsed 44px pill** top-right; tap to expand into current panel; expanded state persists per-session (not per-trip)
- `CompassRosette` moves to **bottom-right of the map**, sitting above the sheet's collapsed peek edge (matches Apple/Google Maps convention)
- `SheetPlanTab` shows an empty-state card when `days.length === 0`:
  - Crest glyph + `A blank page.` headline
  - 3 numbered action buttons: (1) Name & dates, (2) Pin first destination, (3) Add day & items — each a tap target that scrolls/opens the relevant affordance
  - Dismissible ("Skip — I'll figure it out")
- `trip-detail__banner-range` shows "Set dates to begin" when `start_date === end_date`
- `.trip-detail__body` gets `overflow-y: auto` and `touch-action: pan-y` so the sheet scrolls at **any detent**, with drag-to-resize still landing only on the handle

### Brainstorm reference mockups (copy into `references/` during implementation)

- `.brainstorm/2972085-1776065318/content/radial-fab.html` — initial A/B
- `.brainstorm/2972085-1776065318/content/radial-fab-v2.html` — split + curved text
- `.brainstorm/2972085-1776065318/content/radial-fab-v3.html` — half size + sweep
- `.brainstorm/2972085-1776065318/content/radial-fab-v4.html` — **final** (inline glyphs, symmetric timing)
- `.brainstorm/2972085-1776065318/content/trip-empty-state.html` — before/after phone mockups + change list

---

## Scope

### Must-Have

- Radial FAB replaces direct auto-create: tapping `+` reveals two options, never creates a trip alone.
- Radial geometry, animation, and labels match v4 mockup (symmetric 420ms conic sweep, curved text via textPath).
- Outside-tap, `×` tap, route change, and `Escape` all close the fan.
- "New Trip" half opens a `NewTripModal` collecting: trip name (required), start date, end date (default today/+1); only persists to DB on confirm.
- "Import" half routes to `/import`.
- `MapLayerControl` defaults to a 44px collapsed pill; pill tap expands it; dismiss collapses it.
- `CompassRosette` relocated to bottom-right of the map surface, positioned so the sheet's peek detent does not cover it.
- `SheetPlanTab` renders the 3-step onboarding card whenever `days.length === 0`; hides automatically when a day is added.
- `trip-detail__banner-range` falls back to "Set dates to begin" when `start_date === end_date`.
- `.trip-detail__body` is independently scrollable at every detent without hijacking the drag-resize gesture.

### Should-Have

- Reduced-motion: `@media (prefers-reduced-motion: reduce)` disables the conic sweep, fades opacity instead.
- FAB ring radius scales with viewport width (compact phones < 360px).
- Onboarding-card "dismiss" decision persists per-trip (so returning users don't see it again if they chose to skip).

### Nice-to-Have

- Third slice in the radial reserved for a future "From template" option (no-op placeholder).
- Keyboard nav: focus trap inside open radial; left/right arrow keys move focus between halves.

---

## Technical Plan

### Affected Components

| File                                                       | Change                                                                                                                                                               |
| :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/layouts/AppShell.vue`                             | Remove `createNewTrip` body; replace FAB button with new `<RadialFab />` component.                                                                                  |
| `src/app/components/RadialFab.vue`                         | **New.** Semicircle, conic mask sweep, two tappable halves, slot-compatible for future slices.                                                                       |
| `src/domains/trip/components/NewTripModal.vue`             | **New.** Headless UI `Dialog` or existing modal pattern; fields: name, start, end; submits via `TripRepository.create`.                                              |
| `src/domains/map/components/MapLayerControl.vue`           | Add `collapsed` state (default `true`); render as 44px pill when collapsed; emit expand/collapse. Session persistence via `sessionStorage` or `usePreferencesStore`. |
| `src/domains/itinerary/views/TripDetailView.vue`           | Move `.trip-detail__rosette` CSS anchor top-right → bottom-right; add `overflow-y: auto` + `touch-action: pan-y` to `.trip-detail__body`; guard `banner-range` copy. |
| `src/domains/itinerary/components/SheetPlanTab.vue`        | Add empty-state `TripEmptyOnboarding` slot when `days.length === 0`.                                                                                                 |
| `src/domains/itinerary/components/TripEmptyOnboarding.vue` | **New.** 3-step card, dismissible, emits `trigger-step`.                                                                                                             |
| `src/app/router.ts`                                        | No route change — `NewTripModal` is in-shell.                                                                                                                        |

### Data Model Changes

None. `NewTripModal` uses existing `TripRepository.create` with explicit user-provided fields instead of random defaults.

New (optional, Should-Have): `trip.onboarding_dismissed_at` — could live in `PersistedTrip` or in a lightweight `trip_ui_state` preferences map. **Decision for spec review:** prefer preferences map (no schema migration).

### API Contracts

N/A (offline-first; uses existing SQLite repository).

### Dependencies

- No new libraries. `@property` custom property + `conic-gradient` mask are both supported in current browser targets (Safari 15.4+, Chrome 110+). Fallback behaviour via `prefers-reduced-motion`.

### Risks

| Risk                                                                                   | Likelihood | Mitigation                                                                                                                    |
| :------------------------------------------------------------------------------------- | :--------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `conic-gradient` mask rendering differs Safari vs Chromium                             | Low        | Test on WebKit; fall back to two rotating half-divs if mask misbehaves.                                                       |
| Drag-to-resize on sheet conflicts with inner scroll                                    | Med        | Attach pointer handler only to `.trip-detail__handle`; give body `touch-action: pan-y`; verify on iOS Safari.                 |
| FAB outside-tap detection closes modal prematurely when NewTripModal is open           | Low        | Close radial _before_ opening modal; gate outside-tap on `!isModalOpen`.                                                      |
| Layer-pill placement conflicts with future rosette placement at bottom-right of map    | Low        | Rosette moves to bottom-right, pill stays top-right — no collision.                                                           |
| Collapsed MapLayerControl hides existing expanded-by-default flows for non-empty trips | Med        | Collapse-by-default everywhere (empty or not); expanded state persists per session so power users only open once per session. |

---

## Acceptance Scenarios

```gherkin
Feature: New Trip Flow
  As a trip planner
  I want to choose between new and import, then land on a guided empty state
  So that I am never dropped onto a broken, blank trip screen

  Background:
    Given the app is open at "/"
    And the bottom tab bar is visible

  Rule: The + FAB never creates a trip on its own

    Scenario: Tapping the + FAB opens the radial fan
      When I tap the "+" FAB
      Then the FAB icon rotates 135 degrees into an "×"
      And a semicircle fans clockwise above the FAB over ~420ms
      And I see a left slice labelled "+ NEW TRIP"
      And I see a right slice labelled "IMPORT ↑"
      And no new trip has been created in the database

    Scenario: Dismissing the fan
      Given the radial fan is open
      When I tap the "×" FAB or outside the fan or press Escape
      Then the fan collapses via a reverse-sweep taking the same duration as open
      And the FAB rotates back to "+"

  Rule: New Trip requires explicit name and dates

    Scenario: Starting a new trip
      Given the radial fan is open
      When I tap the left "+ NEW TRIP" slice
      Then a "New trip" modal opens with fields: name, start date, end date
      And start/end default to today and tomorrow

    Scenario: Submitting the new trip modal
      Given I have entered "Kyoto Winter" as the name and dates 2026-12-20 to 2026-12-28
      When I confirm
      Then a trip is created in the repository with those values
      And I am routed to "/trips/<slug>"
      And the trip-detail banner shows "Kyoto Winter" and "2026-12-20 → 2026-12-28"

    Scenario: Cancelling the modal creates nothing
      When I dismiss the modal without confirming
      Then no trip is created
      And I remain on the current route

  Rule: Import routes to the existing flow

    Scenario: Tapping the import slice
      Given the radial fan is open
      When I tap the right "IMPORT ↑" slice
      Then I am routed to "/import"
      And the ImportView renders

  Rule: A fresh trip lands on a usable layout

    Scenario: Layer control is collapsed on arrival
      Given I just created a trip and landed on "/trips/<slug>"
      Then MapLayerControl is rendered as a 44px pill top-right
      And the "Field Journal" banner top-left is not overlapped

    Scenario: Compass sits bottom-right
      Given I am on "/trips/<slug>"
      Then CompassRosette is anchored bottom-right of the map surface
      And it is not hidden behind any overlay

    Scenario: Plan tab shows onboarding when empty
      Given the trip has zero days
      Then the Plan tab renders a 3-step onboarding card
      And the card offers "Name & dates", "Pin first destination", "Add day & items"

    Scenario: Onboarding dismisses when a day is added
      Given the onboarding card is visible
      When the first day is added
      Then the onboarding card is no longer rendered
      And normal Plan-tab content is shown

    Scenario: Banner range fallback on same-day trip
      Given start_date equals end_date
      Then the banner range reads "Set dates to begin"

    Scenario: Sheet scrolls at any detent
      Given the sheet is at the "half" detent and has content overflowing its body
      When I drag inside the sheet body
      Then the body scrolls
      And the sheet detent does not change
      And dragging on the handle still resizes the sheet
```

---

## Task Breakdown

| ID   | Task                                                                                                              | Priority | Dependencies | Status  |
| :--- | :---------------------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | `RadialFab.vue` — geometry, conic mask sweep, `×` rotation, outside-tap/Escape close                              | High     | None         | pending |
| T1.1 | SVG `textPath` labels with inline glyphs; reduced-motion fallback                                                 | High     | T1           | pending |
| T1.2 | Slot API for future slices; keyboard left/right focus                                                             | Med      | T1           | pending |
| T2   | `NewTripModal.vue` — fields, validation, submit via `TripRepository.create`                                       | High     | None         | pending |
| T3   | Wire `AppShell.vue`: replace `createNewTrip` with `<RadialFab>` emitting `new`/`import`; mount modal              | High     | T1, T2       | pending |
| T4   | `MapLayerControl` — collapsed pill state, session persistence                                                     | High     | None         | pending |
| T5   | `TripDetailView` — move rosette bottom-right; banner-range fallback; body scroll + `touch-action`                 | High     | None         | pending |
| T6   | `TripEmptyOnboarding.vue` — card + 3 step actions; wire into `SheetPlanTab`                                       | High     | None         | pending |
| T6.1 | Onboarding dismiss persistence (preferences map)                                                                  | Med      | T6           | pending |
| T7   | Copy brainstorm HTMLs into `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/references/`           | Low      | None         | pending |
| T8   | Tests: unit (radial events, modal submit), component (empty-state render), Playwright (FAB → modal → detail flow) | High     | T1-T6        | pending |
| T9   | Manual QA checklist on iOS Safari + Chrome mobile emulation                                                       | High     | T8           | pending |

---

## Exit Criteria

- [ ] All Must-Have scenarios pass in CI
- [ ] No regressions on related features (trip list, import flow, sheet detent drag, map controls)
- [ ] Playwright flow covers: tap `+` → tap New → modal → confirm → lands on trip-detail with collapsed pill + bottom-right rosette + onboarding card visible
- [ ] `gitnexus_impact` clean on all modified symbols
- [ ] Brainstorm HTML mockups copied into `references/` for future designers
- [ ] `gitnexus_detect_changes` scope matches expected file list before commit

---

## References

- Brainstorm final mockup: `.brainstorm/2972085-1776065318/content/radial-fab-v4.html`
- Brainstorm empty-state mockup: `.brainstorm/2972085-1776065318/content/trip-empty-state.html`
- Screenshots: `.playwright-mcp/trips-home.png`, `.playwright-mcp/new-trip-broken.png`
- Epic PR: #146 (epic/10-full-flow-stabilization)
- Prior sibling spec: `docs/specs/epic-10-full-flow-stabilization/f10-1-layout-and-design-depth/`

---

## Post-approval steps (blocked by plan mode)

When the plan is approved:

1. Copy this file into `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-new-trip-flow-design.md`.
2. Copy the five brainstorm HTMLs into `.../f10-2-new-trip-flow/references/`.
3. Update the daily note with a spec pointer.
4. Begin T1 (`RadialFab.vue`).

---

_Authored by: Clault KiperS 4.6_
