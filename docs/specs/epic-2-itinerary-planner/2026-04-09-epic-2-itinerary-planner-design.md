# Feature: Epic 2 — Itinerary Planner

## Overview

**User Story**: As a trip planner, I want a map-centric itinerary experience with a video-editor-style timeline so that I can visualize, plan, and animate my trip spatially and temporally.

**Problem**: The data layer for trips, days, and items exists (Epic 1) but has no UI or interaction model. Users cannot view, create, or manage itineraries.

**Out of Scope**:

- Map rendering and MapLibre integration (Epic 3)
- Real road routing / OpenRouteService integration (future stretch goal)
- Timeline drag-and-drop reordering of items (deferred to F2.5b, post-MVP)
- City/trip-leg structural grouping (cities are emergent from item locations)
- Cloud sync, sharing, booking, budget features (later epics)

---

## Success Condition

> This feature is complete when a user can create a trip, add/edit/delete items across days, scrub through a zoomable timeline with a free-sliding viewport window, play back the trip animation, and see items rendered as cards in a list fallback view — all without requiring the map (Epic 3).

---

## Open Questions

| #   | Question                                                                                                      | Raised By  | Resolved |
| :-- | :------------------------------------------------------------------------------------------------------------ | :--------- | :------- |
| 1   | Playback speeds: 1x, 2x, 4x available. User can follow animation or free-roam independently.                  | Brainstorm | [x]      |
| 2   | No snapping — viewport always free-floats for immersive experience. User chooses whether to follow animation. | Brainstorm | [x]      |
| 3   | Location search lives in Epic 2 (item editor). Epic 3 adds fly-to-location on the map.                        | Brainstorm | [x]      |

---

## Scope

### Must-Have

- **F2.1 Trip Viewport Store & Trip Context**: Pinia store managing which trip is open, viewport window (time range), playhead position, zoom level. Derives visible items/days/route segments reactively. Trip-level CRUD (create, edit name/dates/destinations, delete). Acceptance: store exposes reactive viewport state; changing window range updates derived visible items within 16ms.

- **F2.2 Timeline Component — Collapsed**: Thin scrub bar with day markers, playback controls (play/pause, speed), current position indicator, draggable playhead. Acceptance: scrubbing the playhead updates TripViewportStore and all subscribers re-render.

- **F2.2 Timeline Component — Expanded**: Day blocks with time-proportional item segments inside. Zoomable (pinch/scroll) between trip-wide and single-day detail. Free-sliding, resizable viewport window (not day-locked). Gradient color transitions between location clusters. Acceptance: viewport window is independently draggable and resizable; zoom smoothly transitions item segment granularity.

- **F2.2 Timeline Component — Playback**: Animates the playhead sliding along the timeline at configurable speed (1x, 2x, 4x). User can independently pan/interact while playback runs — playback does not lock the viewport. A "follow" toggle re-centers the viewport on the playhead when enabled. Acceptance: play button starts animation; pause stops; speed control cycles 1x/2x/4x; user can freely interact during playback without interrupting it; "follow" toggle snaps viewport to playhead.

- **F2.3 Item CRUD — Floating Card**: Tap an item (on timeline or list) to show a floating card with key info (name, time, type, location). Inline-editable for quick tweaks. Acceptance: card appears positioned relative to the item; inline edits persist immediately via ItemRepository.

- **F2.3 Item CRUD — Full-Screen Editor**: Expand button on floating card morphs to full-screen editor. All fields: name, time_start, time_end, duration, type, category, location (name, address, with geocoding search), cost (amount, currency), booked status, notes/body. Location search provides autocomplete results with lat/lng — Epic 3 later adds fly-to-location on the map. Acceptance: all PersistedItem fields are editable; location search returns geocoded results; save persists via ItemRepository; cancel discards changes.

- **F2.3 Item CRUD — Creation**: Two entry points — "+" button on timeline gap/day block, and a global add button in the list view. Pre-fills day and time from context. Acceptance: new item appears in correct day at correct sort_order; TripViewportStore recomputes.

- **F2.3 Item CRUD — Deletion**: Delete from floating card or full-screen editor with confirmation. Acceptance: item removed from ItemRepository; timeline and list update reactively.

- **F2.4 List Fallback View**: Card-based view of items in the current viewport window. Sorted by time, grouped by day with soft gradient dividers. Drag-and-drop reordering within and across days. Acceptance: list reflects viewport window contents; drag reorder calls ItemRepository.reorder() / moveToDay(); changes reflect in timeline.

- **F2.5 Route Data Layer**: Computes connected path between items with locations. Displacement vectors with directional arrowheads. Transit-type classification (flight arc, train, drive, walk). Layered detail levels (city-to-city at trip zoom, item-to-item at day zoom). Acceptance: route geometry updates reactively when items change; outputs structured data that Epic 3 map can consume.

- **F2.6 Trip Overview & Navigation**: Trips list page replacing current placeholder. Trip cards with destination summary, date range, item count, status badge. Tap to enter viewport view. Router: `/trips/:slug` for viewport experience. Acceptance: trip list loads from TripRepository; tapping a card navigates to `/trips/:slug` and initializes TripViewportStore.

### Should-Have

- **Keyboard shortcuts**: Space for play/pause, arrow keys for step-by-step item navigation, +/- for zoom.
- **Item type icons**: Visual icons for activity, meal, transport, stay, shopping, rest in timeline segments and cards.

### Nice-to-Have

- **Timeline minimap**: A tiny overview strip above the expanded timeline showing the full trip with the current viewport window highlighted (like a code editor's minimap).
- **Undo/redo**: For item CRUD operations via a command stack.

---

## Technical Plan

**Affected Components**:

| Area               | Files (new or modified)                                                 |
| :----------------- | :---------------------------------------------------------------------- |
| Viewport Store     | `src/domains/itinerary/stores/trip-viewport-store.ts` (new)             |
| Trip Context Store | `src/domains/trip/stores/trip-context-store.ts` (new)                   |
| Timeline           | `src/domains/itinerary/components/TimelineCollapsed.vue` (new)          |
| Timeline           | `src/domains/itinerary/components/TimelineExpanded.vue` (new)           |
| Timeline           | `src/domains/itinerary/components/TimelineViewportWindow.vue` (new)     |
| Item Editor        | `src/domains/itinerary/components/ItemFloatingCard.vue` (new)           |
| Item Editor        | `src/domains/itinerary/components/ItemFullEditor.vue` (new)             |
| List Fallback      | `src/domains/itinerary/components/ItemListView.vue` (new)               |
| Route Data         | `src/domains/itinerary/services/route-computation-service.ts` (new)     |
| Trip Overview      | `src/domains/trip/views/TripsView.vue` (modified — replace placeholder) |
| Trip Viewport View | `src/domains/itinerary/views/TripViewportView.vue` (new)                |
| Router             | `src/app/router.ts` (modified — add `/trips/:slug`)                     |
| Item Service       | `src/domains/itinerary/services/item-service.ts` (new)                  |
| Location Search    | `src/domains/itinerary/services/location-search-service.ts` (new)       |

**Data Model Changes**:

- No schema changes. Epic 1's schema (trips, days, items, destinations, trip_tags) is sufficient.
- All new state is client-side (Pinia stores, computed properties).

**Existing Code to Reuse**:

- `ItemRepository` (`src/domains/itinerary/repositories/ItemRepository.ts`) — `findByDayId()`, `reorder()`, `moveToDay()`, full CRUD
- `DayRepository` (`src/domains/trip/repositories/DayRepository.ts`) — `findByTripId()`, `findWithItems()`
- `TripRepository` (`src/domains/trip/repositories/TripRepository.ts`) — `findWithEverything()` for full trip load
- `DestinationRepository` (`src/domains/trip/repositories/DestinationRepository.ts`) — `findByTripId()`
- `generateNanoid()` (`src/lib/trkip-format/ids/generate-id.ts`) — ID generation for new items/days
- `PersistedItem`, `PersistedDay`, `PersistedTrip` types — domain models
- `ItemType` enum — activity, meal, transport, stay, shopping, rest
- `BaseRepository` pattern — constructor injection, parameterized SQL

**Dependencies**:

- Vue 3 + Pinia (existing)
- TailwindCSS + Headless UI (existing)
- A drag-and-drop library for list reorder (evaluate: `vue-draggable-plus` or `@dnd-kit/vue`)
- Geocoding provider for location search (evaluate: Nominatim/OpenStreetMap free tier, or Photon geocoder — no API key required)

**Risks**:

| Risk                                                                   | Likelihood | Mitigation                                                                                |
| :--------------------------------------------------------------------- | :--------- | :---------------------------------------------------------------------------------------- |
| Timeline zoom performance with many items (100+ items across 14+ days) | Medium     | Virtualize timeline segments; only render items in/near viewport window                   |
| Drag-and-drop cross-day moves with sort_order recalculation            | Low        | ItemRepository.moveToDay() already handles this atomically                                |
| Playback animation frame budget (16ms per frame for 60fps)             | Medium     | Debounce store updates during playback; use requestAnimationFrame                         |
| Viewport store becoming a god object                                   | Medium     | Split into trip-context-store (which trip) and trip-viewport-store (window/playhead/zoom) |

---

## Acceptance Scenarios

```gherkin
Feature: F2.1 Trip Viewport Store & Trip Context
  As a trip planner
  I want the app to track which trip I'm viewing and what time window I'm focused on
  So that all UI components stay synchronized

  Background:
    Given a trip "japan-2026" exists with 10 days and 30 items

  Rule: Trip context manages the active trip

    Scenario: Load trip into context
      Given I am on the trips list page
      When I tap the "japan-2026" trip card
      Then the trip context store loads the full trip data
      And the router navigates to "/trips/japan-2026"

    Scenario: Trip context provides reactive data
      Given "japan-2026" is loaded in the trip context
      When I add a new item to Day 3
      Then the trip context store reflects the new item count
      And the viewport store recomputes visible items

  Rule: Viewport window controls visible time range

    Scenario: Initialize viewport to full trip
      Given "japan-2026" is loaded in the trip context
      When the viewport view mounts
      Then the viewport window spans the full trip duration (Day 1 start to Day 10 end)
      And all 30 items are in the visible items set

    Scenario: Narrow viewport window
      Given the viewport window spans the full trip
      When I drag the viewport window to cover only Day 3 through Day 5
      Then only items from Days 3, 4, and 5 appear in the visible items set
      And items from other days are excluded

    Scenario: Viewport window is free-sliding
      Given the viewport window covers Day 3 through Day 5
      When I drag the window right by half a day
      Then the window now covers Day 3 afternoon through Day 5 afternoon
      And the visible items set updates to match the new time range

  Rule: Playhead tracks current position within viewport

    Scenario: Scrub playhead
      Given the viewport window covers Day 3 through Day 5
      When I drag the playhead to the midpoint of Day 4
      Then the playhead position reflects Day 4 noon
      And the active item is the item closest to that time

Feature: F2.2 Timeline Component
  As a trip planner
  I want a video-editor-style timeline strip
  So that I can navigate my trip temporally

  Background:
    Given a trip "japan-2026" is loaded with 10 days and 30 items

  Rule: Collapsed timeline provides scrub and playback

    Scenario: Scrub via collapsed timeline
      Given the timeline is in collapsed state
      When I drag the playhead along the scrub bar
      Then the playhead position updates in the viewport store
      And the current day/time indicator updates

    Scenario: Play back the trip
      Given the timeline is in collapsed state
      When I tap the play button
      Then the viewport window begins sliding forward along the timeline
      And the playhead advances at the configured speed

    Scenario: Pause playback
      Given playback is running
      When I tap the pause button
      Then the viewport window stops advancing
      And the playhead holds its current position

  Rule: Expanded timeline shows day blocks with item segments

    Scenario: Expand the timeline
      Given the timeline is in collapsed state
      When I tap the expand handle
      Then the timeline panel expands to show day blocks
      And each day block contains time-proportional item segments

    Scenario: Zoom into a single day
      Given the timeline is expanded at trip-wide zoom
      When I pinch-to-zoom on Day 3
      Then Day 3 expands to fill the timeline width
      And individual item segments show name labels

    Scenario: Zoom out to full trip
      Given the timeline is zoomed into Day 3
      When I pinch-to-zoom out
      Then all days are visible as equal-width blocks
      And item segments shrink to colored bars without labels

  Rule: Viewport window is draggable and resizable

    Scenario: Resize viewport window
      Given the timeline is expanded
      When I drag the right edge of the viewport window
      Then the window widens or narrows
      And the visible items set updates accordingly

    Scenario: Gradient transitions between location clusters
      Given Day 3 items are in Kyoto and Day 4 items are in Osaka
      When the timeline is expanded showing both days
      Then a gradient color transition appears between Day 3 and Day 4 segments

Feature: F2.3 Item CRUD & Editor
  As a trip planner
  I want to create, view, edit, and delete itinerary items
  So that I can build my day-by-day plan

  Background:
    Given a trip "japan-2026" is loaded
    And Day 3 has items: "Fushimi Inari" at 09:00, "Lunch at Nishiki" at 12:00

  Rule: Floating card shows item summary

    Scenario: View item floating card
      Given the list fallback view is showing Day 3 items
      When I tap "Fushimi Inari"
      Then a floating card appears showing name, time (09:00-11:30), type (activity), and location

    Scenario: Inline edit on floating card
      Given the floating card for "Fushimi Inari" is visible
      When I tap the time field and change it to "09:30"
      Then the item's time_start is updated to "09:30" via ItemRepository
      And the timeline segment repositions accordingly

  Rule: Full-screen editor provides complete item editing

    Scenario: Expand to full-screen editor
      Given the floating card for "Fushimi Inari" is visible
      When I tap the expand button
      Then the card morphs into a full-screen editor
      And all fields are editable: name, time_start, time_end, duration, type, category, location (with search), cost, booked, body

    Scenario: Save changes from full-screen editor
      Given the full-screen editor is open for "Fushimi Inari"
      When I change the name to "Fushimi Inari Shrine" and tap save
      Then the item is updated in the database
      And the floating card, timeline, and list all reflect the new name

    Scenario: Cancel discards changes
      Given the full-screen editor is open with unsaved changes
      When I tap cancel
      Then changes are discarded
      And the item retains its original values

  Rule: Items can be created from multiple entry points

    Scenario: Create item from timeline
      Given the timeline is expanded on Day 3
      When I tap the "+" area at the 14:00 mark
      Then a new item editor opens pre-filled with Day 3 and time_start 14:00
      And saving creates the item via ItemRepository

    Scenario: Create item from list view
      Given the list fallback view is showing Day 3
      When I tap the "+" button at the bottom of Day 3's section
      Then a new item editor opens pre-filled with Day 3

  Rule: Items can be deleted with confirmation

    Scenario: Delete an item
      Given the floating card for "Lunch at Nishiki" is visible
      When I tap the delete button and confirm the dialog
      Then the item is removed from the database
      And it disappears from the timeline and list view

Feature: F2.4 List Fallback View
  As a trip planner
  I want a card-based list of items in my current viewport window
  So that I can manage my itinerary before the map is available

  Background:
    Given a trip "japan-2026" is loaded with 10 days and 30 items
    And no map renderer is available (Epic 3 not yet integrated)

  Rule: List shows items within the viewport window

    Scenario: List reflects viewport window contents
      Given the viewport window covers Day 3 through Day 5
      Then the list shows items from Days 3, 4, and 5 only
      And items are sorted by time within each day

    Scenario: List updates when viewport changes
      Given the list shows Days 3-5 items
      When I slide the viewport window to cover Days 5-7
      Then the list smoothly transitions to show Days 5, 6, and 7 items

  Rule: Day groups use gradient dividers

    Scenario: Day grouping with gradient transitions
      Given the list shows items from multiple days
      Then days are separated by soft gradient dividers
      And each day group shows a header with day number, date, and city name

  Rule: Drag-and-drop reordering

    Scenario: Reorder items within a day
      Given Day 3 shows "Fushimi Inari" then "Lunch at Nishiki"
      When I drag "Lunch at Nishiki" above "Fushimi Inari"
      Then the sort_order is updated via ItemRepository.reorder()
      And the timeline segments reflect the new order

    Scenario: Move item to a different day
      Given "Lunch at Nishiki" is in Day 3
      When I drag it into the Day 4 section
      Then the item moves to Day 4 via ItemRepository.moveToDay()
      And Day 3 and Day 4 both update in the timeline

Feature: F2.5 Route Data Layer
  As a trip planner
  I want the system to compute route geometry between my items
  So that the map (Epic 3) can render my trip path

  Background:
    Given a trip with items that have locations:
      | day | item | lat | lng |
      | 1   | Tokyo Tower | 35.6586 | 139.7454 |
      | 1   | Shibuya | 35.6595 | 139.7004 |
      | 2   | Fushimi Inari | 34.9671 | 135.7727 |

  Rule: Route computes displacement vectors between consecutive located items

    Scenario: Compute intra-day route
      When the route data layer processes Day 1
      Then it produces a displacement vector from Tokyo Tower to Shibuya
      And the vector has a directional arrowhead

    Scenario: Compute inter-day route
      When the route data layer processes Day 1 to Day 2
      Then it produces a displacement vector from Shibuya to Fushimi Inari

  Rule: Transit type classification

    Scenario: Flight detection
      Given a transport item with type "transport" between cities 500km+ apart
      Then the route segment is classified as "flight" with an arc path

    Scenario: Walking detection
      Given consecutive items within 2km
      Then the route segment is classified as "walk" with a dotted line

  Rule: Layered detail levels

    Scenario: Trip-wide zoom shows city-to-city only
      Given the viewport window covers the full trip
      Then the route data outputs only inter-city segments (Tokyo to Kyoto)

    Scenario: Day zoom shows item-to-item
      Given the viewport window covers only Day 1
      Then the route data outputs all item-to-item segments within Day 1

Feature: F2.6 Trip Overview & Navigation
  As a trip planner
  I want to see all my trips and tap into one to start planning
  So that I can manage multiple trips

  Background:
    Given trips exist: "japan-2026" (planning, 10 days), "bali-2026" (active, 5 days)

  Rule: Trip list shows all trips

    Scenario: View trips list
      Given I am on the home page "/"
      Then I see trip cards for "japan-2026" and "bali-2026"
      And each card shows: name, date range, destination summary, item count, status badge

  Rule: Navigation to trip viewport

    Scenario: Enter a trip
      Given I am on the trips list
      When I tap the "japan-2026" card
      Then the router navigates to "/trips/japan-2026"
      And the TripViewportView loads with the full trip

    Scenario: Navigate back to trips list
      Given I am viewing "japan-2026" in the viewport view
      When I tap the back button
      Then I return to the trips list at "/"

  Rule: Trip CRUD

    Scenario: Create a new trip
      Given I am on the trips list
      When I tap the "New Trip" button
      Then a trip creation form appears
      And I can set name, start date, end date, home currency, and destinations

    Scenario: Delete a trip
      Given I am on the trips list
      When I long-press "bali-2026" and tap delete
      Then the trip and all its days, items, and destinations are removed
      And the trips list refreshes
```

---

## Task Breakdown

| ID       | Task                                                                                                                 | Priority | Dependencies       | Status  |
| :------- | :------------------------------------------------------------------------------------------------------------------- | :------- | :----------------- | :------ |
| **F2.1** | **Trip Viewport Store & Trip Context**                                                                               |          |                    |         |
| T1       | Create `trip-context-store.ts` — load trip by slug, trip-level CRUD, expose reactive FullTrip                        | High     | None               | pending |
| T1.1     | Create `trip-viewport-store.ts` — viewport window (start/end time), playhead, zoom level, derived visible items/days | High     | T1                 | pending |
| T1.2     | Unit tests for viewport store — window manipulation, derived items filtering, playhead clamping                      | High     | T1.1               | pending |
| **F2.2** | **Timeline Component**                                                                                               |          |                    |         |
| T2       | Create `TimelineCollapsed.vue` — scrub bar, day markers, play/pause button, speed control, playhead                  | High     | T1.1               | pending |
| T2.1     | Create `TimelineExpanded.vue` — day blocks with item segments, zoom controls, gradient transitions                   | High     | T1.1               | pending |
| T2.2     | Create `TimelineViewportWindow.vue` — draggable, resizable viewport overlay on timeline                              | High     | T2.1               | pending |
| T2.3     | Implement playback animation — requestAnimationFrame loop advancing viewport window                                  | High     | T2, T1.1           | pending |
| T2.4     | Timeline zoom — pinch/scroll gesture handling, smooth transition between zoom levels                                 | Med      | T2.1               | pending |
| T2.5     | Unit + integration tests for timeline components                                                                     | High     | T2-T2.4            | pending |
| **F2.3** | **Item CRUD & Editor**                                                                                               |          |                    |         |
| T3       | Create `item-service.ts` — business logic for create/update/delete, sort_order management                            | High     | T1                 | pending |
| T3.1     | Create `ItemFloatingCard.vue` — positioned card with key fields, inline edit, expand button                          | High     | T3                 | pending |
| T3.2     | Create `ItemFullEditor.vue` — full-screen editor with all fields, save/cancel, card-to-fullscreen animation          | High     | T3.1               | pending |
| T3.3     | Item creation flow — "+" on timeline and list, pre-fill day/time from context                                        | High     | T3, T2.1           | pending |
| T3.4     | Create `location-search-service.ts` — geocoding autocomplete via Nominatim/Photon, returns name/address/lat/lng      | High     | None               | pending |
| T3.5     | Item deletion with confirmation dialog                                                                               | Med      | T3                 | pending |
| T3.6     | Unit + integration tests for item CRUD and location search                                                           | High     | T3-T3.5            | pending |
| **F2.4** | **List Fallback View**                                                                                               |          |                    |         |
| T4       | Create `ItemListView.vue` — card list grouped by day, gradient dividers, viewport-aware filtering                    | High     | T1.1, T3           | pending |
| T4.1     | Drag-and-drop reordering — within-day and cross-day moves                                                            | High     | T4                 | pending |
| T4.2     | Unit + integration tests for list view and drag reorder                                                              | High     | T4.1               | pending |
| **F2.5** | **Route Data Layer**                                                                                                 |          |                    |         |
| T5       | Create `route-computation-service.ts` — displacement vectors, directional arrows, transit classification             | Med      | T1.1               | pending |
| T5.1     | Layered detail levels — city-to-city at trip zoom, item-to-item at day zoom                                          | Med      | T5                 | pending |
| T5.2     | Unit tests for route computation                                                                                     | Med      | T5.1               | pending |
| **F2.6** | **Trip Overview & Navigation**                                                                                       |          |                    |         |
| T6       | Replace TripsView placeholder — trip card list with destination summary, status badges                               | High     | None               | pending |
| T6.1     | Update router — add `/trips/:slug` route, lazy-load TripViewportView                                                 | High     | T6                 | pending |
| T6.2     | Create `TripViewportView.vue` — orchestrates timeline + list fallback, initializes stores                            | High     | T6.1, T1.1, T2, T4 | pending |
| T6.3     | Trip creation form — name, dates, currency, destinations                                                             | Med      | T6                 | pending |
| T6.4     | Trip deletion with cascade confirmation                                                                              | Med      | T6                 | pending |
| T6.5     | BDD feature files for all acceptance scenarios                                                                       | High     | T6.4               | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on Epic 1 features (889 existing tests green)
- [ ] TripViewportStore contract is documented and stable for Epic 3 consumption
- [ ] Route data layer outputs structured geometry consumable by MapLibre (verified by type contract, not rendering)
- [ ] Playback animation maintains 60fps on a mid-range device (throttled CPU in DevTools)
- [ ] Drag-and-drop reorder works on both touch and pointer devices
- [ ] All new components have unit tests; coverage does not drop below 90% statement

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md`
- Epic issue: #3
- Epic PR: #12
- Epic 1 schema: `src/shared/db/migrations/001-initial-schema.ts`
- ItemRepository: `src/domains/itinerary/repositories/ItemRepository.ts`
- DayRepository: `src/domains/trip/repositories/DayRepository.ts`
- TripRepository: `src/domains/trip/repositories/TripRepository.ts`
- Prior council (Epic 1 merge): `2026-03-30-123516-council-merge-pr-11-epic-1-trip-data-model.md`

---

_Authored by: Clault KiperS 4.6_
