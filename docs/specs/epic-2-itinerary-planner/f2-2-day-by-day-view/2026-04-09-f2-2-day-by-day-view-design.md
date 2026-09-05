# Feature: F2.2 — Day-by-Day View

## Overview

**User Story**: As a trip planner, I want a day-by-day itinerary view so that I can see and navigate all my planned activities across every day of a trip in one place.

**Problem**: Without this feature there is no way to open a trip and see its days or items — the trips list is a placeholder and there is no trip detail page. The two reactive stores built in F2.1 have no UI surface.

**Out of Scope**:

- Item CRUD (add/edit/delete items) — deferred to F2.3
- Drag-and-drop reordering — deferred to F2.5
- Timeline view with gap/overlap analysis — deferred to F2.6
- Map route layer — deferred to F3.x
- Trip creation — deferred to a future feature

---

## Success Condition

> This feature is complete when a user can open the app, see a list of their saved trips, tap a trip, and view all its days as collapsible cards — each showing a mini timeline bar when collapsed and a time-ordered item list with type-colored dots when expanded.

---

## Open Questions

| #   | Question           | Raised By | Resolved |
| :-- | :----------------- | :-------- | :------- |
| 1   | No open questions. | —         | [x]      |

---

## Scope

### Must-Have

- **Trip list renders all trips**: `TripsView` shows a real list of trips from `TripRepository.findAll()` using the compact card style by default.
- **Tap trip navigates to detail**: Tapping a trip card navigates to `/trips/:slug` and loads the trip via `useTripContextStore`.
- **Day list renders all days**: `TripDetailView` shows all days for the loaded trip as collapsed `DayCardCollapsed` components.
- **Collapsed card shows day number + mini bar**: Each collapsed card shows day number hero, weekday label, title, date, item count, and a colored mini timeline bar derived from item types and time spans.
- **Tap to expand/collapse**: Tapping a day card toggles its expanded state via `useDayExpansion`.
- **Expanded card shows time-ordered item list**: Each item renders as a row with a time column, type-colored dot, item name, and duration pill (if timed).
- **Timeless items render with dash + dimmed style**: Items without `time_start` show `—` in the time column and reduced opacity.
- **Loading state**: `TripDetailView` shows a skeleton/spinner while `context.loading` is true.
- **Error state**: `TripDetailView` shows an error message when `context.error` is set (e.g. trip not found).
- **Settings toggle for card style**: `SettingsView` exposes a toggle between compact and cover card styles, persisted via `usePreferencesStore`.

### Should-Have

- **Cover card style**: `TripCardCover` with gradient header and flag emoji, rendered when `preferences.tripCardStyle === 'cover'`.
- **Empty day state**: A friendly empty-state message when a day has no items.

### Nice-to-Have

- **Expand-all / collapse-all** action in `TripDetailView` header.

---

## Technical Plan

**Affected Components**:

- `src/app/router.ts` — add `/trips/:slug` route
- `src/domains/trip/views/TripsView.vue` — replace placeholder
- `src/domains/trip/components/TripList.vue` — new
- `src/domains/trip/components/TripCardCompact.vue` — new
- `src/domains/trip/components/TripCardCover.vue` — new
- `src/domains/itinerary/views/TripDetailView.vue` — new
- `src/domains/itinerary/components/DayList.vue` — new
- `src/domains/itinerary/components/DayCardCollapsed.vue` — new
- `src/domains/itinerary/components/DayCardExpanded.vue` — new
- `src/domains/itinerary/components/ItemRow.vue` — new
- `src/domains/itinerary/composables/use-day-expansion.ts` — new
- `src/app/views/SettingsView.vue` — replace placeholder with theme + card style toggles
- New store: `src/shared/stores/preferences-store.ts` (persists to `localStorage` under `trkip:preferences`)

**Data Model Changes**:

- No schema changes. All data comes from `useTripContextStore` (loaded via `TripRepository.findWithEverything`).
- `TripRepository.findAll()` inherited from `BaseRepository` — no new method needed.

**API Contracts**: N/A — offline-first, all data from SQLite via repositories.

**Dependencies**:

- F2.1 (`useTripContextStore`, `useTripViewportStore`) — already merged in PR #116.
- `TripRepository` — already exists.
- `useThemeStore` pattern — mirror for `usePreferencesStore`.

**Item Type → Color Mapping**:
| Type | Color |
|:-----|:------|
| `transport` / `activity` | purple (`#7c6af7` / `var(--color-accent-primary)`) |
| `stay` | teal (`#52c4a0`) |
| `meal` | red (`#e86d6d`) |
| `shopping` / `rest` / unknown | neutral (`var(--color-ink-dim)`) |

**Risks**:
| Risk | Likelihood | Mitigation |
|:-----|:-----------|:-----------|
| `TripRepository.findAll()` returns empty in tests (no seeded data) | Medium | Seed fixture trips in unit test setup |
| Mini timeline bar computation edge cases (all timeless items, zero-duration day) | Low | Graceful fallback: render solid bar in neutral color |
| `usePreferencesStore` localStorage key collides with future settings | Low | Use namespaced key `trkip:preferences` and store full preferences object |

---

## Acceptance Scenarios

```gherkin
Feature: Day-by-Day View
  As a trip planner
  I want a day-by-day itinerary view
  So that I can see all my planned activities for every day of a trip

  Background:
    Given the app is loaded
    And the database contains a trip "Japan Spring 2026" with slug "japan-2026"
    And that trip has 3 days with items

  Rule: Trip list displays all saved trips

    Scenario: User sees list of trips on launch
      Given I am on the Trips tab
      Then I should see a list of trip cards
      And each card shows the trip name, date range, and status badge

    Scenario: User taps a trip to open the day-by-day view
      Given I am on the Trips tab
      When I tap the "Japan Spring 2026" trip card
      Then I should be navigated to "/trips/japan-2026"
      And the day-by-day view should load

  Rule: Day-by-day view shows all days for a trip

    Scenario: All days render as collapsed cards with day number and mini bar
      Given I have navigated to "/trips/japan-2026"
      And the trip has finished loading
      Then I should see 3 collapsed day cards
      And each card shows a day number, title, date, item count, and mini timeline bar

    Scenario: Tap a collapsed day expands it to show the item timeline
      Given I am viewing the day-by-day view for "japan-2026"
      When I tap the collapsed card for "Day 1"
      Then "Day 1" should expand to show its item list
      And all other day cards should remain collapsed

    Scenario: Tap an expanded day collapses it back
      Given "Day 1" is expanded
      When I tap the header of "Day 1"
      Then "Day 1" should collapse back to the summary card

  Rule: Expanded day shows items in time order

    Scenario: Timed items display with time, type dot, name, and duration pill
      Given "Day 1" is expanded
      And "Day 1" has an item "Flight NH201" of type "transport" at 09:00 with duration 150 minutes
      Then I should see a row showing "09:00", a purple dot, "Flight NH201", and "2h 30m"

    Scenario: Timeless items display with dash and dimmed style
      Given "Day 1" is expanded
      And "Day 1" has an item "Explore Shinjuku" with no time_start
      Then I should see a row showing "—", a neutral dot, and "Explore Shinjuku" at reduced opacity

    Scenario: Empty day shows a placeholder message
      Given the trip has a day with no items
      When I expand that day card
      Then I should see an empty-state message such as "No items planned for this day"

  Rule: Trip list card style is configurable

    Scenario: Default card style is compact rows
      Given I have not changed any preferences
      When I view the Trips tab
      Then trip cards should be displayed in compact row style

    Scenario: User toggles to cover cards in settings
      Given I am on the Settings tab
      When I toggle the trip card style to "Cover"
      Then the Trips tab should display trip cards with a gradient cover header

  Rule: Loading and error states

    Scenario: Loading spinner shown while trip data loads
      Given I navigate to "/trips/japan-2026"
      When the trip data has not yet loaded
      Then I should see a loading indicator

    Scenario: Error message shown when trip is not found
      Given I navigate to "/trips/nonexistent-trip"
      When the load completes
      Then I should see an error message indicating the trip was not found
```

---

## Task Breakdown

| ID  | Task                                                                                                 | Priority | Dependencies | Status  |
| :-- | :--------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1  | Add `/trips/:slug` route to `router.ts` + create `TripDetailView.vue` shell                          | High     | None         | pending |
| T2  | Create `usePreferencesStore` with `tripCardStyle` setting + localStorage persistence                 | High     | None         | pending |
| T3  | Build `TripCardCompact` + `TripCardCover` components                                                 | High     | None         | pending |
| T4  | Build `TripList` + update `TripsView` to render real trip list via `TripRepository.findAll()`        | High     | T3           | pending |
| T5  | Build `ItemRow` component (time column + type dot + name + duration pill + timeless style)           | High     | None         | pending |
| T6  | Build `DayCardCollapsed` (day number hero + mini timeline bar)                                       | High     | None         | pending |
| T7  | Build `DayCardExpanded` (H1: time rail + connected dots using `ItemRow`)                             | High     | T5           | pending |
| T8  | Create `useDayExpansion` composable (Set of expanded day IDs, toggle/expand/collapse actions)        | High     | None         | pending |
| T9  | Build `DayList` (orchestrates collapsed/expanded cards via `useDayExpansion`)                        | High     | T6, T7, T8   | pending |
| T10 | Wire `TripDetailView` (load trip via context store, error/loading states, render `DayList`)          | High     | T1, T9       | pending |
| T11 | Update `SettingsView` with card style toggle (uses `usePreferencesStore`)                            | Med      | T2           | pending |
| T12 | Write Gherkin feature file + unit tests for `useDayExpansion`, `DayCardCollapsed`, `DayCardExpanded` | High     | T10, T11     | pending |

**Parallelizable**: T1, T2, T3, T5, T6, T8 can all start simultaneously.

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on existing features (import flow, export flow, theme toggle)
- [ ] `TripDetailView` loads and renders within 200ms of store data being available
- [ ] Item type color mapping matches the spec table for all six `ItemType` values
- [ ] `usePreferencesStore` persists `tripCardStyle` across page reloads
- [ ] Unit test coverage for `useDayExpansion` composable: toggle, expand, collapse, expand-all, reset
- [ ] `DayCardCollapsed` and `DayCardExpanded` have component-level unit tests
- [ ] Feature file committed to `features/itinerary/f2-2-day-by-day-view.feature`
- [ ] Code coverage does not drop below 80% statement

---

## References

- Related specs: `docs/superpowers/specs/2026-03-31-f2-1-trip-viewport-store-design.md`
- Parent epic: Issue #3 (Epic 2: Itinerary Planner)
- Issue: #117
- Branch: `feature/117-feature-f2-2-day-by-day-view`

---

_Authored by: Clault KiperS 4.6_
