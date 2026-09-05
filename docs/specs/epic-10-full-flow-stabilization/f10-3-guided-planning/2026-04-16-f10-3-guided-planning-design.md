# F10.3 Guided Planning

**Epic**: 10 - Full Flow Stabilization  
**Feature ID**: F10.3  
**Date**: 2026-04-16  
**Spec path**: `docs/specs/epic-10-full-flow-stabilization/f10-3-guided-planning/2026-04-16-f10-3-guided-planning-design.md`  
**Status**: Implemented; validated during Epic 10 closeout

## Context

> The problem statements below describe the pre-implementation state. The
> feature shipped via PR #168; current browser coverage lives in
> `tests/e2e/new-trip-guided.spec.ts`.

At design time, repo behavior was close to the desired planning flow, but the key pieces were still disconnected:

- `src/app/layouts/AppShell.vue` creates a trip and routes immediately. It does not scaffold day rows from the submitted date range.
- `src/domains/itinerary/views/TripDetailView.vue` still treats planning as a checklist flow: onboarding card, explicit pin-drop step, and manual `handleAddDay`.
- `TripDetailView.handlePinDropDestination` currently writes only a `PersistedDestination`, so map drops help viewport fit but do not create a schedulable planning object.
- `src/domains/map/stores/use-pin-store.ts` already supports persisted pins with `day_id: null` and promotion into itinerary items through `promotePoiToItinerary`.
- `src/shared/stores/preferences-store.ts` already persists trip-level planning affordances such as sheet detents and onboarding dismissal, so guided-mode state belongs in the same store.

The gap is not missing infrastructure. The gap is that dates, first-drop guidance, and unscheduled planning still behave like separate features.

## User Story

As a trip planner, I want days to exist automatically when I set dates, I want my first map drop to become a schedulable unscheduled place, and I want the first-trip guidance to happen directly on the planning surface, so that planning feels like one continuous flow instead of a wizard plus a separate map.

## Success Condition

This feature is complete when:

- Creating a trip with both dates lands on a trip that already has the full inclusive day range persisted.
- A first-time user can tap the map once, see an unscheduled place appear, and assign it to a day without using the onboarding card or opening a separate planner flow.
- User-dropped pins have a stable unscheduled state until assigned to a day.
- Guided treatment is automatic for a fresh user, turns off after the first successful assignment, and can be re-enabled globally from Settings.

## Scope

### Must Have

**M1. Auto-day scaffold from trip dates**

When a trip has both `start_date` and `end_date`, the inclusive day range must exist after:

- trip creation in `AppShell.onModalSubmit`
- trip edit in `TripDetailView.handleEditSubmit`
- trip load in `TripDetailView.onMounted` as a repair path

Rules:

- The behavior is idempotent.
- Missing days are appended by `day_number`; duplicates must never be created.
- Extending the end date appends the missing days.
- Trips without both dates are a no-op.

Boundary:

- This slice does **not** reflow existing day dates when `start_date` changes after days already exist. Existing rows are preserved, and the UI warns when day dates fall outside the trip range.

**M2. Non-blocking day/date mismatch warning**

The plan surface must show a non-blocking warning whenever any persisted day date falls outside the current trip date range.

Rules:

- Warning state is derived from current trip data plus current persisted days, not transient component state.
- The warning survives reload because it is recomputed from persisted data.
- The warning covers both shortened date ranges and manually-created out-of-range days.
- The warning does not delete or mutate data.

**M3. Guided mode state in preferences**

Add two booleans to `preferences-store.ts`:

- `hasCompletedFirstTrip`
- `guidedPlanningEnabled`

Guided mode is active when:

```ts
!hasCompletedFirstTrip || guidedPlanningEnabled
```

Rules:

- `hasCompletedFirstTrip` flips only after a pin is successfully assigned to a day.
- `guidedPlanningEnabled` is an explicit user override from Settings.
- Existing onboarding-dismissal data stays for back-compat; this feature does not depend on it.

**M4. Persist unscheduled user pins**

A map drop must create a persistent unscheduled planning object:

- Write a `PersistedPin` with `source: 'user'` and `day_id: null`.
- Show that pin in an unscheduled swimlane above Day 1.
- Allow one-tap assignment to any visible day via existing `promotePoiToItinerary`.

Rules:

- POI search pins stay transient and do not appear in the swimlane.
- The first user drop for a trip also seeds a `PersistedDestination` only when the trip has no destinations yet, so viewport-fit behavior still works.
- The user pin write is the priority write. Destination seeding is secondary and must not block the unscheduled planning flow.

**M5. Guided first-drop treatment**

When guided mode is active and the trip has no destinations:

- show a non-blocking map overlay prompting the first drop
- allow the first map tap to drop immediately
- auto-switch the sheet to the Plan tab and raise it to `half` after the first successful user pin for that trip

Rules:

- Guided first drop must not require the onboarding card or a separate button press to enter pin-drop mode.
- Silent mode keeps the current tab and sheet behavior.
- Guided treatment ends globally once the user successfully assigns a pin to a day, unless the Settings override is enabled.

**M6. Unscheduled discoverability**

Add a floating chip that appears whenever the trip has unscheduled user pins.

Rules:

- Copy: `"N unscheduled"`.
- It appears in both guided and silent modes.
- Tapping it switches to the Plan tab if needed, then scrolls the plan body to the swimlane.
- It disappears when the unscheduled count returns to zero.

**M7. Remove checklist onboarding**

Delete `TripEmptyOnboarding.vue` and remove the related props, emits, and mount-time sheet behavior from `TripDetailView` and `SheetPlanTab`.

Replacement behavior:

- If the trip has zero itinerary items and zero unscheduled user pins, show a single inline empty-state line in the Plan tab.
- The guided overlay and unscheduled swimlane replace the old checklist as the first-use guidance.

**M8. Settings toggle**

Add a `Planning` section to `SettingsView.vue` with a segmented `On / Off` control for `guidedPlanningEnabled`.

Label:

`Show guided hints when planning`

Help copy:

`Re-enables the first-trip planning hints, including the first-drop prompt and auto-rise behavior.`

### Should Have

- Guided-only day reveal animation when scaffolded days first appear.
- Drag-to-assign from the unscheduled swimlane onto an existing day target, if it can reuse the current drag/drop affordances without widening scope.

### Out of Scope

- Automatic start-date reflow for trips that already have persisted days.
- Pulling transient POI search results into the swimlane.
- New telemetry or analytics infrastructure.
- Rewriting existing intra-day or cross-day reorder behavior.
- Schema changes or migrations.

## Technical Plan

### Data And State Decisions

- No migration is required.
- `pins.day_id` is already nullable in migration `003-pins-table.ts`.
- `items.day_id` remains required; unscheduled state lives in pins, not items.
- Day uniqueness is already enforced by migration `006-days-unique-day-number.ts`.
- The existing manual `Add day` affordance remains. If a user intentionally creates days outside the trip range, the warning covers that state.

### Implementation Touchpoints

| File                                                              | Change                                                                                                                                   |
| :---------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/layouts/AppShell.vue`                                    | After `TripRepository.create`, scaffold days before routing to the detail view.                                                          |
| `src/app/layouts/__tests__/AppShell.spec.ts`                      | Add coverage for create-with-dates auto-scaffold behavior.                                                                               |
| `src/domains/itinerary/services/scaffoldDays.ts`                  | New idempotent day-scaffold helper.                                                                                                      |
| `src/domains/itinerary/services/__tests__/scaffoldDays.spec.ts`   | New focused unit tests for scaffold behavior and out-of-range detection.                                                                 |
| `src/domains/itinerary/composables/use-guided-mode.ts`            | New composable exposing `isGuidedMode` and `markFirstTripComplete`.                                                                      |
| `src/domains/itinerary/views/TripDetailView.vue`                  | Integrate scaffold-on-load/edit, derive date mismatch warning, rewrite pin-drop flow, remove onboarding behavior, wire guided auto-rise. |
| `src/domains/itinerary/views/__tests__/TripDetailView.spec.ts`    | Replace onboarding assertions with scaffold, warning, guided-flow, and unscheduled-flow coverage.                                        |
| `src/domains/itinerary/components/SheetPlanTab.vue`               | Remove onboarding card, render warning + swimlane + inline empty state.                                                                  |
| `src/domains/itinerary/components/UnscheduledSwimlane.vue`        | New component for unscheduled user pins and day assignment chips.                                                                        |
| `src/domains/itinerary/components/UnscheduledChip.vue`            | New floating chip for unscheduled-count discoverability.                                                                                 |
| `src/domains/itinerary/components/DateRangeWarning.vue`           | New non-blocking warning component for out-of-range days.                                                                                |
| `src/domains/itinerary/components/__tests__/SheetPlanTab.spec.ts` | Update expectations for no onboarding card, warning rendering, swimlane rendering, and empty-state behavior.                             |
| `src/domains/map/components/TripMapSurface.vue`                   | Add a guided first-drop activation path and render the first-drop overlay in the map layer stack.                                        |
| `src/domains/map/components/MapFirstRunOverlay.vue`               | New guided first-drop overlay component.                                                                                                 |
| `src/domains/map/components/__tests__/TripMapSurface.spec.ts`     | Add coverage for guided overlay visibility and first-drop activation behavior.                                                           |
| `src/shared/stores/preferences-store.ts`                          | Add guided-mode booleans and persistence wiring.                                                                                         |
| `src/app/views/SettingsView.vue`                                  | Add `Planning` section and toggle.                                                                                                       |
| `src/app/views/__tests__/SettingsView.spec.ts`                    | Add persistence coverage for the Planning toggle.                                                                                        |

### 1. Day Scaffold Helper

Create `src/domains/itinerary/services/scaffoldDays.ts` as an idempotent write helper.

Behavior:

1. Return immediately when either trip date is missing.
2. Compute the inclusive target date range from `start_date` through `end_date`.
3. Create only the missing `day_number` rows for that range.
4. Never rewrite or delete existing days in this slice.
5. Return both:
   - `createdDayNumbers`
   - `outOfRangeDayNumbers`

Important detail:

- `outOfRangeDayNumbers` should be derived from persisted `day.date` values relative to the trip range, not from `day_number > targetDayCount`. That catches shortened trips and manually-created extra days without relying on local component state.

Implementation note:

- Keep the helper easy to unit test. Do not force unit tests to boot a real SQLite adapter when a fake repository dependency is enough.

### 2. Create, Edit, And Load Integration

**Create path**

- In `AppShell.onModalSubmit`, create the trip first, then scaffold days, then route to the detail view.
- This ensures the first detail load sees the already-persisted days.

**Load path**

- In `TripDetailView.onMounted`, after `loadTrip`, run the same scaffold helper as a repair path.
- Refresh the trip context only when the helper actually created missing days.
- Remove the old onboarding-driven "raise sheet to half" branch.

**Edit path**

- In `TripDetailView.handleEditSubmit`, save the edited trip first, then run the scaffold helper, then refresh.
- If trip save succeeds but scaffolding fails, keep the saved trip and surface a non-blocking error; do not attempt a rollback.
- The load path remains the recovery path for incomplete follow-up writes.

### 3. Guided Mode And Preferences

Create `src/domains/itinerary/composables/use-guided-mode.ts`:

- expose `isGuidedMode`
- expose `markFirstTripComplete`

`markFirstTripComplete` is called only after a successful unscheduled-pin assignment.

This keeps the state transition aligned with the real completion moment: not the first map drop, but the first successful planning action.

### 4. Unscheduled Pins And Assignment Flow

Update `TripDetailView.handlePinDropDestination` so a map drop creates a persisted user pin:

- `source: 'user'`
- `day_id: null`
- `sort_order: null`

If the trip currently has zero destinations:

- create the user pin first
- then best-effort seed the first `PersistedDestination`

This ordering preserves the planning flow even if destination seeding fails.

`UnscheduledSwimlane.vue` should:

- read `usePinStore().persistedPins`
- filter to `source === 'user' && day_id === null`
- render rows with day chips
- call existing `promotePoiToItinerary`
- call `markFirstTripComplete` after a successful promotion

`promotePoiToItinerary` already writes both the itinerary item and the saved pin state. This feature should reuse that behavior rather than introduce a second assignment path.

### 5. Guided First-Drop Overlay

Add `MapFirstRunOverlay.vue` to the map layer stack.

Visibility:

- `isGuidedMode === true`
- trip has zero destinations

Content:

- pulsing crosshair treatment
- copy: `Tap anywhere to drop your first destination.`

Accessibility and interaction rules:

- `aria-hidden="true"`
- `pointer-events: none`
- the map remains directly interactive

Critical contract:

- Guided first drop must reuse the existing cursor/preview/click behavior in `TripMapSurface`, but it must not require manual `pinDropStore.activate()` first.
- Implementation can introduce a dedicated `guidedDropEnabled` prop or equivalent merged `dropModeActive` logic; the important part is behavior, not the exact prop name.

### 6. Plan Surface Simplification

Remove `TripEmptyOnboarding.vue` entirely.

After this change:

- there is no checklist card in `SheetPlanTab`
- there are no onboarding emits or props between `TripDetailView` and `SheetPlanTab`
- the empty trip state becomes a single inline line shown only when both itinerary items and unscheduled pins are absent

This keeps the plan tab focused on real planning data instead of a parallel wizard.

### 7. Settings

Extend `SettingsView.vue` with a `Planning` section between `Trip Cards` and `Trip Defaults`.

Requirements:

- segmented `On / Off` control
- persisted through `preferences-store.ts`
- existing settings layout and visual language stay intact

## Risks And Mitigations

| Risk                                                                                            | Severity | Mitigation                                                                                                                                                    |
| :---------------------------------------------------------------------------------------------- | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Start-date edits after planning would require day-date reflow, which this slice does not handle | Medium   | Make it explicit out of scope. Preserve data, show the warning, and avoid silent rewrites.                                                                    |
| Trip update and day scaffold are separate writes                                                | Medium   | Treat scaffold as best-effort follow-up work. Keep the trip save, show a non-blocking error, and let the load path repair missing days later.                 |
| Guided first drop conflicts with the existing explicit pin-drop mode                            | Medium   | Model guided drop as an alternate activation path for the same map interaction, then fall back to the explicit pin-drop path once the trip has a destination. |
| Floating unscheduled chip appears while another tab is active                                   | Low      | Tapping the chip must first switch to `plan`, then scroll the plan body to the swimlane anchor.                                                               |
| First pin can require both a pin write and a destination seed write                             | Low      | Write the user pin first so the planning flow is never blocked by destination seeding.                                                                        |

## Acceptance Scenarios

```gherkin
Feature: Auto-day scaffold

  Scenario: Creating a trip with dates lands on persisted days
    Given I create a trip with dates 2026-06-01 through 2026-06-05
    When the app routes to the trip detail view
    Then Days 1 through 5 already exist
    And I did not need to press "Add day"

  Scenario: Extending the end date appends missing days
    Given a trip already has Days 1 through 3
    When I edit the trip end date from 2026-06-03 to 2026-06-06
    Then Days 4 through 6 are created
    And Days 1 through 3 are unchanged
```

```gherkin
Feature: Date range warning

  Scenario: Shortening dates does not delete persisted days
    Given a trip has Days 1 through 5 dated 2026-06-01 through 2026-06-05
    When I change the trip end date to 2026-06-03
    Then Days 4 and 5 still exist
    And the plan tab shows a non-blocking warning about out-of-range days

  Scenario: Moving the start date does not silently reflow existing days
    Given a trip already has persisted days with items
    When I move the trip start date earlier or later
    Then the existing day rows are preserved
    And the UI warns if any day dates now fall outside the trip range
```

```gherkin
Feature: Guided first drop

  Scenario: A fresh user can drop directly on the map
    Given localStorage has no guided-planning preferences
    And the trip has no destinations
    When I tap the map once
    Then a persistent unscheduled user pin is created
    And the plan tab becomes active
    And the sheet rises to half
    And no onboarding card was required
```

```gherkin
Feature: Unscheduled planning

  Scenario: Assigning an unscheduled pin creates an itinerary item
    Given the trip has an unscheduled user pin
    And the plan tab shows the unscheduled swimlane
    When I tap the Day 2 chip for that pin
    Then the pin leaves the swimlane
    And a new itinerary item appears under Day 2
    And preferences.hasCompletedFirstTrip becomes true

  Scenario: The floating chip returns me to the swimlane
    Given the trip has 3 unscheduled user pins
    And I am viewing the Budget tab
    When I tap "3 unscheduled"
    Then the active tab switches to Plan
    And the swimlane scrolls into view
```

```gherkin
Feature: Guided mode persistence

  Scenario: Returning users get the silent path by default
    Given hasCompletedFirstTrip is true
    And guidedPlanningEnabled is false
    When I open a trip with no destinations
    Then the first-drop overlay is not shown
    And dropping a pin does not auto-raise the sheet

  Scenario: Settings can re-enable guided treatment
    Given hasCompletedFirstTrip is true
    When I set "Show guided hints when planning" to On
    And I open a trip with no destinations
    Then the first-drop overlay is shown
```

```gherkin
Feature: Onboarding removal

  Scenario: Empty trips no longer show the checklist card
    Given a trip has no itinerary items and no unscheduled user pins
    When I open the Plan tab
    Then there is no "TripEmptyOnboarding" checklist card
    And I see a single inline empty-state line instead
```

## Task Breakdown

| ID   | Task                                                                                                     | Priority | Dependencies     | Status   |
| :--- | :------------------------------------------------------------------------------------------------------- | :------- | :--------------- | :------- |
| T1.1 | Add `hasCompletedFirstTrip` and `guidedPlanningEnabled` to `preferences-store.ts` and persistence wiring | High     | None             | complete |
| T1.2 | Create `use-guided-mode.ts`                                                                              | High     | T1.1             | complete |
| T1.3 | Implement `scaffoldDays.ts` and focused unit tests                                                       | High     | None             | complete |
| T2.1 | Wire day scaffolding into `AppShell.onModalSubmit`                                                       | High     | T1.3             | complete |
| T2.2 | Wire scaffold-on-load and scaffold-on-edit into `TripDetailView.vue`                                     | High     | T1.3             | complete |
| T2.3 | Derive out-of-range warning state from persisted trip + day data                                         | High     | T2.2             | complete |
| T2.4 | Add or update `AppShell` and `TripDetailView` tests for create/edit/load scaffold behavior               | High     | T2.1, T2.2, T2.3 | complete |
| T3.1 | Update `handlePinDropDestination` to persist a user pin and best-effort seed the first destination       | High     | None             | complete |
| T3.2 | Build `UnscheduledSwimlane.vue` and `UnscheduledChip.vue`                                                | High     | T1.2             | complete |
| T3.3 | Integrate the swimlane into `SheetPlanTab.vue` and wire assignment to `promotePoiToItinerary`            | High     | T3.1, T3.2       | complete |
| T3.4 | Mark first-trip completion after successful assignment                                                   | High     | T1.2, T3.3       | complete |
| T3.5 | Add or update `SheetPlanTab` and `TripDetailView` tests for swimlane and unscheduled chip behavior       | High     | T3.3, T3.4       | complete |
| T4.1 | Build `MapFirstRunOverlay.vue`                                                                           | Medium   | T1.2             | complete |
| T4.2 | Add guided first-drop activation behavior in `TripMapSurface.vue`                                        | High     | T4.1             | complete |
| T4.3 | Wire guided auto-switch and auto-rise after first user pin                                               | Medium   | T3.1, T4.2       | complete |
| T4.4 | Add or update `TripMapSurface` and `TripDetailView` tests for guided overlay and direct-drop behavior    | Medium   | T4.2, T4.3       | complete |
| T4.5 | Add guided-only day reveal animation                                                                     | Low      | T2.2             | complete |
| T5.1 | Delete `TripEmptyOnboarding.vue`                                                                         | High     | T3.3             | complete |
| T5.2 | Remove onboarding props, emits, and mount-time branches from `TripDetailView.vue` and `SheetPlanTab.vue` | High     | T5.1             | complete |
| T5.3 | Replace the old checklist with a single inline empty-state line                                          | High     | T5.2             | complete |
| T5.4 | Update stale onboarding-based tests in `TripDetailView.spec.ts` and `SheetPlanTab.spec.ts`               | High     | T5.2             | complete |
| T6.1 | Add the `Planning` settings section and segmented toggle                                                 | Medium   | T1.1             | complete |
| T6.2 | Add `SettingsView` persistence tests for the Planning toggle                                             | Medium   | T6.1             | complete |
| T7.1 | Add drag-to-assign from the swimlane if it can reuse existing drag/drop primitives cleanly               | Low      | T3.3             | complete |

## Exit Criteria

- `scaffoldDays` has dedicated unit coverage for no-op, append, idempotent, and out-of-range cases.
- Updated component/view tests cover `AppShell`, `TripDetailView`, `SheetPlanTab`, `TripMapSurface`, and `SettingsView` where behavior changed.
- `vue-tsc --noEmit` passes.
- There are zero references to `TripEmptyOnboarding` under `src/`.
- Manual verification passes for:
  - fresh-install guided trip
  - second trip silent mode
  - end-date extension
  - shortened-date warning
  - unscheduled-chip navigation from a non-Plan tab
- No new migration is added.
- Data invariants hold:
  - unscheduled state exists only in pins
  - `items.day_id IS NULL` remains impossible
  - persisted unscheduled pin count matches the UI count

## References

- Design reference: `.brainstorm/1776179-1776317259/content/planning-surface.html`
- F10.2 design: `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-new-trip-flow-design.md`
- `src/app/layouts/AppShell.vue`
- `src/domains/itinerary/views/TripDetailView.vue`
- `src/domains/itinerary/components/SheetPlanTab.vue`
- `src/domains/map/components/TripMapSurface.vue`
- `src/domains/map/stores/use-pin-store.ts`
- `src/shared/stores/preferences-store.ts`
- `src/shared/db/migrations/003-pins-table.ts`
- `src/shared/db/migrations/006-days-unique-day-number.ts`
