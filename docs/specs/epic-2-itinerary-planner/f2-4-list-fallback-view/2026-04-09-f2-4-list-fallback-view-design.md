# Feature: F2.4 — List Fallback View

## Overview

**User Story**: As a trip planner, I want a full-screen card list of my itinerary items with a persistent mini-map for spatial context so that I can focus on editing and reordering my plan without losing sight of where everything is.

**Problem**: After F2.3, items can be created and edited but the day-by-day view is the only surface — it can't reorder, it can't move items between days, and it has no persistent map context. The viewport window introduced by F2.1 has no UI surface consuming it. Users need a focused list mode for heavy editing and reordering, with the map always within reach.

**Out of Scope**:

- The real map renderer — delivered by Epic 3 (F2.4 uses a placeholder for the map strip).
- Timeline component (F2.2 scrub bar / expanded timeline) — separate feature.
- Location-based sorting, proximity hints, or route-aware reordering — Epic 3.
- Undo/redo of drag operations.
- Animated item transitions during viewport playback sliding.

---

## Success Condition

> This feature is complete when a user can toggle the trip view into list mode, see all days grouped in a scrollable list with viewport-window days highlighted and outside-window days dimmed, drag items to reorder them within a day, drag items into a different day's section to move them, resize the bottom map strip between collapsed, partial and fullscreen states, and switch the viewport handling between dim-and-highlight and strict-filter modes — with every change persisted to SQLite and reflected reactively in the day-by-day (cards) view.

---

## Open Questions

| #   | Question                                                                                                                                                                                     | Raised By  | Resolved                                               |
| :-- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------- | :----------------------------------------------------- |
| 1   | D&D library: `vue-draggable-plus` (Vue-native Sortable.js wrapper, smaller bundle, native cross-list `group` option) vs `@dnd-kit/vue` (more flexible, heavier, React-first port).           | Spec       | [x] `vue-draggable-plus` confirmed.                    |
| 2   | After `ItemRepository.moveToDay()`, the moved item retains its original `sort_order`. To land at the drop position, follow `moveToDay()` with `reorder()` on the destination day.            | Brainstorm | [x] Confirmed during brainstorm.                       |
| 3   | Map strip fullscreen state — for F2.4 (before Epic 3), fullscreen shows a placeholder with the same header chrome as the eventual map view, or does fullscreen exit list mode back to cards? | Spec       | [x] Placeholder with same map header chrome confirmed. |

---

## Scope

### Must-Have

- **Mode toggle in `TripDetailView` header**: A `viewMode` toggle switches between `'cards'` (existing `DayList`) and `'list'` (new `ItemListFallbackView`). Toggle state persisted via `usePreferencesStore` under a new `tripViewMode` key.
- **Full-screen list**: In list mode, `ItemListFallbackView` occupies the main content area above the map strip.
- **Day-grouped sections**: Items are grouped under a day header showing day number, weekday, date, and city name (from the first destination of that day when available). Sections separated by soft gradient dividers.
- **Time-sorted items within each day**: Items with `time_start` appear first sorted ascending by time; timeless items follow, sorted by `sort_order`.
- **Viewport dim/highlight (default mode C)**: Days inside `useTripViewportStore.visibleDays` are rendered at full opacity with an accent on the day header; days outside are rendered at reduced opacity. All days remain scrollable.
- **Strict-filter toggle (mode A)**: A button on the list header switches to filter mode — only viewport-window days are rendered. Toggling back restores the dim/highlight view. Toggle state persisted via `usePreferencesStore` under a new `listViewportMode` key (`'highlight' | 'filter'`).
- **Drag-to-reorder within a day**: Grip handle (⠿) on the left edge of each item row plus long-press anywhere on the row activates drag. Dropping in a new position within the same day calls `ItemRepository.reorder(dayId, newOrderedIds)` and then `useTripContextStore.refresh()`.
- **Drag-to-move across days**: Dragging an item into a different day's section calls `ItemRepository.moveToDay(itemId, newDayId)`, then `ItemRepository.reorder(newDayId, reorderedIds)` with the item inserted at the drop index, then `refresh()`.
- **Tap (without long-press) opens `ItemModal`**: Tap on the row opens the F2.3 modal for view/edit. Drag handle and long-press do NOT open the modal.
- **Resizable bottom map strip (`MapResizablePanel`)**: Three states — collapsed (thin drag handle, ~12px), partial (default ~30% of viewport height), fullscreen (entire screen minus list header, list becomes inaccessible until map is resized down). Resize state persisted via `usePreferencesStore` under `mapStripHeight`.
- **Map strip placeholder (F2.4)**: For F2.4 the map strip renders a styled placeholder with the map header chrome and a "Map coming in Epic 3" label. This lets the resize behaviour and layout be built and tested now.
- **Reactive store refresh**: After every reorder or cross-day move, `useTripContextStore.refresh()` is called so cards mode and any timeline subscriber also update.
- **Empty viewport state**: In filter mode (A), if the viewport window covers no days (or all visible days have no items), the list shows a friendly empty state.

### Should-Have

- **Visual drop zone**: A dashed outline or highlighted gap in the day section shows where the dragged item will land.
- **Disabled state during save**: While a reorder or cross-day move is being persisted, the list is non-interactive (`pointer-events: none` + opacity 0.6) to prevent double-fires.
- **Accent color per day header**: The gradient divider between days uses the same colour palette as `DayCardCollapsed`'s mini-bar for continuity between modes.

### Nice-to-Have

- **Spring-based drag animation**: Item cards slide smoothly into new positions on drop (CSS transition or FLIP technique).
- **Auto-scroll the list when viewport changes**: When the user slides the viewport window on the map (post Epic 3), the list auto-scrolls to bring the new in-window days into view in highlight mode.
- **Day header collapse**: Tap a day header to collapse/expand its items independently of the main day expansion state.

---

## Technical Plan

**Affected Components**:

| File                                                          | Action | Notes                                                                                                                                 |
| :------------------------------------------------------------ | :----- | :------------------------------------------------------------------------------------------------------------------------------------ |
| `src/domains/itinerary/components/ItemListFallbackView.vue`   | Create | Main list: day sections, item rows, dim/highlight, drag zones, drop zone visuals                                                      |
| `src/domains/itinerary/components/MapResizablePanel.vue`      | Create | Bottom map strip — collapsed/partial/fullscreen states, drag to resize                                                                |
| `src/domains/itinerary/composables/use-viewport-highlight.ts` | Create | Computes day highlight/dim classification, handles A/C mode toggle, persists to preferences                                           |
| `src/domains/itinerary/composables/use-item-drag.ts`          | Create | D&D: within-day reorder + cross-day move, calls repository, triggers refresh, exposes `isDragging` / `isSaving` refs                  |
| `src/domains/itinerary/views/TripDetailView.vue`              | Modify | Add `viewMode` ref wired to preferences, mount `MapResizablePanel`, swap `DayList` ↔ `ItemListFallbackView`, add header toggle button |
| `src/shared/stores/preferences-store.ts`                      | Modify | Add `tripViewMode`, `listViewportMode`, `mapStripHeight` keys                                                                         |
| `package.json`                                                | Modify | Add `vue-draggable-plus` dependency                                                                                                   |

**Data Model Changes**: None. All data flows through `useTripViewportStore.visibleDays` / `visibleItems` and `useTripContextStore`.

**Key existing interfaces**:

```typescript
// useTripViewportStore — src/domains/itinerary/stores/trip-viewport-store.ts
const visibleDays: ComputedRef<readonly PersistedDay[]>
const visibleItems: ComputedRef<readonly PersistedItem[]>
const windowStart: ComputedRef<number>
const windowEnd: ComputedRef<number>

// ItemRepository — src/domains/itinerary/repositories/ItemRepository.ts
async reorder(dayId: string, itemIds: string[]): Promise<void>
  // Updates sort_order for each id in the given order, scoped to dayId

async moveToDay(itemId: string, newDayId: string): Promise<PersistedItem>
  // Updates day_id only; does NOT update sort_order

// useTripContextStore — src/domains/trip/stores/trip-context-store.ts
async refresh(findWithEverything: fn): Promise<void>
  // Re-fetches full trip; all subscribers re-render
```

**Cross-day move sequence**:

```
onDrop(itemId, sourceDayId, destDayId, destIndex):
  1. await ItemRepository.moveToDay(itemId, destDayId)
  2. compute new destDay item order with item inserted at destIndex
  3. await ItemRepository.reorder(destDayId, newOrderedIds)
  4. await useTripContextStore.refresh(findWithEverything)
```

**D&D library integration** (`vue-draggable-plus` — pending OQ #1):

```vue
<VueDraggable
  v-model="dayItems"
  group="items"
  :animation="150"
  handle=".drag-handle"
  delay="400"
  delay-on-touch-only
  @end="onDragEnd"
/>
```

- `group: 'items'` enables cross-day moves natively.
- `handle` limits drag-start to grip icon on desktop.
- `delay: 400` + `delay-on-touch-only` implements long-press anywhere on the row for touch devices.

**Preferences store schema addition** (`src/shared/stores/preferences-store.ts`):

```typescript
{
  tripCardStyle: 'compact' | 'cover' // existing
  tripViewMode: 'cards' | 'list' // NEW
  listViewportMode: 'highlight' | 'filter' // NEW
  mapStripHeight: number // NEW — pixel height, default 240
}
```

**Dependencies**:

- F2.1 (`useTripViewportStore.visibleDays`, `visibleItems`) — merged to `epic/3`.
- F2.2 (`DayList`, `ItemRow` format reference, `use-day-expansion.ts` pattern) — merged to `epic/3`.
- F2.3 (`ItemModal`, `useItemCrud`) — merged to `epic/3`.
- Epic 1 (`ItemRepository.reorder()`, `moveToDay()`) — available.
- `vue-draggable-plus` — to be installed (see OQ #1).

**Branch prerequisite**: Branch `feature/120-feature-f2-4-list-fallback-view` is already based on `epic/3-epic-itinerary-planner` (tip `1e54969`). No rebase needed.

**Risks**:

| Risk                                                                             | Likelihood | Mitigation                                                                                             |
| :------------------------------------------------------------------------------- | :--------- | :----------------------------------------------------------------------------------------------------- |
| `moveToDay` leaves stale `sort_order`, placing item at wrong slot                | Medium     | Always follow `moveToDay` with `reorder` on destination day (see cross-day move sequence above)        |
| D&D library conflicts with Vue 3 reactivity on `visibleDays` (readonly computed) | Medium     | Keep a local mutable copy of item arrays inside the D&D slot; reconcile with store on drop             |
| Long-press delay conflicts with list scroll on mobile                            | Medium     | Use `delay-on-touch-only` so desktop drags start instantly; tune 400ms threshold during implementation |
| Viewport window moves during an active drag (e.g. playhead advancing)            | Low        | Freeze viewport updates while `isDragging` is true; flush queued update after drop                     |
| Resizing map strip fights list scroll gestures                                   | Low        | Dedicated drag handle strip at the top of `MapResizablePanel`; pointer events on handle only           |

---

## Acceptance Scenarios

```gherkin
Feature: F2.4 List Fallback View
  As a trip planner
  I want a full-screen card list with a persistent mini-map
  So that I can edit and reorder my itinerary with spatial context

  Background:
    Given a trip "japan-2026" is loaded with 5 days and 12 items:
      | day | name               | time_start | sort_order |
      | 1   | Narita Airport     | 09:00      | 0          |
      | 1   | Hotel Check-In     | 15:00      | 1          |
      | 2   | Senso-ji Temple    | 09:30      | 0          |
      | 2   | Lunch at Ichiran   | 12:00      | 1          |
      | 2   | Shibuya Crossing   | 18:00      | 2          |
      | 3   | Fushimi Inari      | 08:00      | 0          |
      | 3   | Lunch at Nishiki   | 12:30      | 1          |
      | 3   | Gion Evening Walk  | 19:00      | 2          |
      | 4   | Arashiyama Bamboo  | 09:00      | 0          |
      | 4   | Kinkaku-ji         | 13:00      | 1          |
      | 5   | Departure          | 10:00      | 0          |
      | 5   | Airport Lounge     | (no time)  | 1          |
    And the viewport window covers Day 2 through Day 3

  Rule: View mode toggle switches between cards and list

    Scenario: Toggle from cards to list
      Given I am viewing the trip in cards mode
      When I tap the view-mode toggle in the header
      Then the cards view is hidden
      And the list view renders with day-grouped sections
      And the map strip is visible at the bottom

    Scenario: View mode is persisted across reloads
      Given I have toggled to list mode
      When I reload the trip page
      Then the list view renders by default

  Rule: Viewport window controls day visibility via highlight or filter mode

    Scenario: Dim-and-highlight (default) shows all days
      Given I am in list mode with viewport mode set to "highlight"
      And the viewport window covers Day 2 through Day 3
      Then Day 1, Day 4, and Day 5 are rendered with reduced opacity
      And Day 2 and Day 3 are rendered at full opacity with header accent
      And the list is scrollable through all five days

    Scenario: Filter mode hides days outside the viewport
      Given I am in list mode with viewport mode set to "filter"
      And the viewport window covers Day 2 through Day 3
      Then only Day 2 and Day 3 sections are rendered
      And Day 1, Day 4, and Day 5 are not in the DOM

    Scenario: Filter mode empty state
      Given I am in filter mode and the viewport window covers days with no items
      Then the list shows a "No items in this window" empty state

    Scenario: Viewport mode toggle is persisted
      Given I have switched viewport mode to "filter"
      When I reload the trip page
      Then the list renders in filter mode

  Rule: Items are grouped by day with time-sorted rows

    Scenario: Items are sorted by time then sort_order
      Given Day 5 has "Departure" at 10:00 and "Airport Lounge" with no time
      Then "Departure" appears first in Day 5
      And "Airport Lounge" appears second with "—" in the time column and reduced opacity

    Scenario: Day headers show identity
      Given the list is rendered
      Then each day header shows day number, weekday, date, and city name

  Rule: Tap opens the item modal without triggering drag

    Scenario: Tap on item row opens modal
      When I tap the "Senso-ji Temple" row
      Then ItemModal opens with "Senso-ji Temple" details
      And no drag is initiated

    Scenario: Tap on grip handle does not open modal
      When I tap the grip handle of "Senso-ji Temple"
      Then ItemModal does not open

  Rule: Drag-to-reorder within a day persists sort_order

    Scenario: Reorder items via grip handle
      Given Day 3 shows "Fushimi Inari", "Lunch at Nishiki", "Gion Evening Walk"
      When I drag "Lunch at Nishiki" via its grip handle to the top of Day 3
      Then the visual order updates immediately
      And ItemRepository.reorder() is called for Day 3 with the new id order
      And useTripContextStore.refresh() is called
      And reloading the trip shows the persisted new order

    Scenario: Reorder items via long-press
      Given Day 2 shows "Senso-ji Temple", "Lunch at Ichiran", "Shibuya Crossing"
      When I long-press "Shibuya Crossing" for 400 ms and drag it to the top
      Then the visual order updates immediately
      And ItemRepository.reorder() is called for Day 2 with the new id order

    Scenario: List is non-interactive while persisting
      Given I have just released a drag operation
      While the repository call is in progress
      Then the list has reduced opacity and does not respond to new drags

  Rule: Drag-to-move across days persists day_id and position

    Scenario: Move item to a different day at a specific position
      Given "Lunch at Nishiki" is in Day 3
      And Day 2 has "Senso-ji Temple", "Lunch at Ichiran", "Shibuya Crossing"
      When I drag "Lunch at Nishiki" into Day 2 between "Lunch at Ichiran" and "Shibuya Crossing"
      Then ItemRepository.moveToDay() is called for the item with Day 2's id
      And ItemRepository.reorder() is called for Day 2 with the item at index 2
      And Day 3 no longer contains "Lunch at Nishiki"
      And Day 2 shows order: "Senso-ji Temple", "Lunch at Ichiran", "Lunch at Nishiki", "Shibuya Crossing"

    Scenario: Moved item lands at drop position, not end of day
      Given Day 2 has items: "Senso-ji Temple", "Lunch at Ichiran", "Shibuya Crossing"
      When I drag "Fushimi Inari" from Day 3 and drop it at position 0 in Day 2
      Then Day 2 shows: "Fushimi Inari", "Senso-ji Temple", "Lunch at Ichiran", "Shibuya Crossing"

    Scenario: Cross-day move failure rolls back
      Given the database write to moveToDay fails
      When I drag "Lunch at Nishiki" from Day 3 into Day 2
      Then an error is surfaced to the user
      And the item remains in Day 3 after refresh

  Rule: Map strip has three resize states

    Scenario: Collapse map strip to handle only
      Given the map strip is in the partial state
      When I drag the handle down until the strip reaches ~12px
      Then only the drag handle is visible
      And the list occupies the rest of the screen

    Scenario: Expand map strip to fullscreen
      Given the map strip is in the partial state
      When I drag the handle up until it reaches the top of the screen
      Then the map occupies the full screen minus list header
      And the list scroll area is not interactable

    Scenario: Resize state is persisted
      Given I have resized the map strip to 400 pixels
      When I reload the trip page
      Then the map strip renders at 400 pixels

    Scenario: F2.4 placeholder rendering
      Given the map strip is in any expanded state
      Then it renders a styled placeholder with "Map coming in Epic 3" label
```

---

## Task Breakdown

| ID    | Task                                                                                                       | Priority | Dependencies | Status  |
| :---- | :--------------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T4.0  | Install `vue-draggable-plus`; resolve OQ #1 and OQ #3                                                      | High     | None         | pending |
| T4.1  | Extend `usePreferencesStore` with `tripViewMode`, `listViewportMode`, `mapStripHeight` keys + tests        | High     | None         | pending |
| T4.2  | Create `use-viewport-highlight.ts` composable — highlight/filter classification + persisted mode toggle    | High     | T4.1         | pending |
| T4.3  | Create `ItemListFallbackView.vue` — day sections, item rows, dim/highlight, empty state (no drag yet)      | High     | T4.0, T4.2   | pending |
| T4.4  | Create `use-item-drag.ts` composable — within-day reorder + cross-day move sequence + error rollback       | High     | T4.0         | pending |
| T4.5  | Wire D&D into `ItemListFallbackView` using `use-item-drag.ts`; grip handle + long-press delay              | High     | T4.3, T4.4   | pending |
| T4.6  | Create `MapResizablePanel.vue` — three-state resize, persisted height, F2.4 placeholder content            | High     | T4.1         | pending |
| T4.7  | Modify `TripDetailView.vue` — add view-mode toggle, swap DayList ↔ ItemListFallbackView, mount map strip   | High     | T4.3, T4.6   | pending |
| T4.8  | Unit tests: `use-viewport-highlight.ts` (highlight/filter switching, persistence)                          | High     | T4.2         | pending |
| T4.9  | Unit tests: `use-item-drag.ts` (within-day reorder, cross-day move, failure rollback)                      | High     | T4.4         | pending |
| T4.10 | Component tests: `ItemListFallbackView.vue` (grouping, sort, tap vs handle, empty state, dim/highlight)    | High     | T4.5         | pending |
| T4.11 | Component tests: `MapResizablePanel.vue` (resize states, persistence)                                      | High     | T4.6         | pending |
| T4.12 | E2E: toggle to list mode, drag-reorder within day, cross-day move, resize map strip on real SQLite fixture | High     | T4.7         | pending |
| T4.13 | BDD `.feature` file: `features/itinerary/f2-4-list-fallback-view.feature` mirroring acceptance scenarios   | Med      | T4.7         | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI (unit + component + E2E).
- [ ] No regressions in F2.2 day-by-day cards view or F2.3 item CRUD modal.
- [ ] `gitnexus_detect_changes` confirms changes scoped to the files in the Technical Plan.
- [ ] `gitnexus_impact` run for every modified public symbol; no HIGH/CRITICAL risk left unaddressed.
- [ ] D&D library decision (OQ #1) and map fullscreen behaviour (OQ #3) recorded in the spec before T4.0 starts.
- [ ] Adversarial council approval on PR #120 before merge (project convention).

---

## References

- Epic 2 spec: `epic-2-itinerary-planner-spec.md`
- F2.1 design: `docs/superpowers/specs/2026-03-31-f2-1-trip-viewport-store-design.md`
- F2.2 spec: `f2-2-day-by-day-view-spec.md`
- F2.3 spec: `item-crud-editor-spec.md`
- GitHub issue: #120 "[Feature] F2.4: List Fallback View"
- Parent epic: #3 (Epic 2: Itinerary Planner)
- Epic branch: `epic/3-epic-itinerary-planner`

---

_Authored by: Clault KiperS 4.6_
