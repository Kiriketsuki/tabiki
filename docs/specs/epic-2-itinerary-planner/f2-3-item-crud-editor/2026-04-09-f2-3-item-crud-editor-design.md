# Feature: Item CRUD & Editor (F2.3)

## Overview

**User Story**: As a trip planner, I want to create, view, edit, and delete itinerary items so that I can build and refine my day-by-day plan.

**Problem**: After F2.2, the day-by-day view displays items as read-only rows. There is no way to add new items, edit existing ones, or remove them. The itinerary is static.

**Out of Scope**:

- Geocoding / location search with coordinates (deferred to Epic 3: Interactive Map)
- Drag-and-drop reordering of items
- Moving items between days
- Undo/redo stack
- Rich text editing for notes

---

## Success Condition

> This feature is complete when a user can tap an item to view its details in a modal card, open a full editor to modify all fields, create new items from a day card or a global button, and delete items with confirmation — all persisted to the database and reflected reactively in the day-by-day view.

---

## Open Questions

| #   | Question                                                                                      | Raised By | Resolved                                                                                                                                                                                   |
| :-- | :-------------------------------------------------------------------------------------------- | :-------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Should the global FAB prompt for which day to add to, or create a "floating" unassigned item? | Spec      | [x] Day selector field in the editor. Pre-filled when opened from a day card, empty and required when opened from the FAB. Users can also reassign items to different days during editing. |

---

## Scope

### Must-Have

- **Modal card (read-only quick view)**: Tap an `ItemRow` to open a centered modal overlay showing name, type badge, time range, duration, location, cost, and booked status. Dismiss via backdrop tap or Escape key.
- **Full editor (morph from card)**: "Edit" button on the card morphs/expands the card into a full-screen editor via CSS animation. All editable fields: day (dropdown selector, required), name (required), type (segmented picker), category (text), time start/end (time pickers), duration (auto-calculated or manual), location (plain text), cost (amount + currency), booked (toggle), notes (textarea).
- **Validation**: Day is required. Name is required. If both time_start and time_end are set, end must be after start. Cost amount must be non-negative if provided. Save button disabled until form is dirty and valid.
- **Create from day card**: "+" button on `DayCardExpanded` opens the full editor directly in create mode with `day_id` pre-filled. New item gets `sort_order` appended to end of that day's items.
- **Create from global FAB**: Floating action button on `TripDetailView` opens the full editor in create mode with the day selector empty (user must pick a day).
- **Delete with inline confirmation**: Delete button on the modal card transforms into "[Cancel] [Confirm Delete]" inline. Confirm removes the item via repository and closes the modal.
- **Discard confirmation**: If the editor has unsaved changes, back/close triggers an inline "Discard changes?" confirmation.
- **Reactive updates**: After any create/update/delete, `useTripContextStore.refresh()` is called so the day-by-day view updates immediately.

### Should-Have

- **Keyboard accessibility**: Escape closes modal/editor. Tab order through form fields. Enter submits when valid.

### Nice-to-Have

- **Transition animation polish**: Spring-based morph animation between card and editor states.

---

## Technical Plan

**Affected Components**:

| File                                                   | Action | Notes                                               |
| :----------------------------------------------------- | :----- | :-------------------------------------------------- |
| `src/domains/itinerary/components/ItemModal.vue`       | Create | Single component: closed / card / editor states     |
| `src/domains/itinerary/composables/useItemForm.ts`     | Create | Form state, dirty tracking, validation, toPayload() |
| `src/domains/itinerary/composables/useItemCrud.ts`     | Create | CRUD ops via ItemRepository + store refresh         |
| `src/domains/itinerary/components/ItemRow.vue`         | Modify | Add `@click` emit for opening modal                 |
| `src/domains/itinerary/components/DayCardExpanded.vue` | Modify | Add "+" button that emits create event              |
| `src/domains/itinerary/views/TripDetailView.vue`       | Modify | Mount `ItemModal`, add global FAB, wire events      |

**Data Model Changes**: None. `PersistedItem` interface and `items` table already have all required fields.

**Dependencies**:

- F2.1 (`useTripContextStore`, `useTripViewportStore`) — merged to `epic/3-epic-itinerary-planner`
- F2.2 (`ItemRow`, `DayCardExpanded`, `TripDetailView`, `DayList`) — on `feature/117`, pending council merge
- `ItemRepository` (Epic 1) — `create()`, `update()`, `delete()`, `findByDayId()` all available
- `generateNanoid()` from `src/lib/trkip-format/ids/` — for new item IDs

**Branch prerequisite**: This branch (`feature/119`) was cut from `main`. Before implementation, rebase onto `epic/3-epic-itinerary-planner` after F2.2 is merged there.

**Key existing interfaces**:

```typescript
// PersistedItem (src/domains/itinerary/models/persisted.ts)
interface PersistedItem {
  readonly id: string
  readonly day_id: string
  readonly type: ItemType // 'activity' | 'meal' | 'transport' | 'stay' | 'shopping' | 'rest'
  readonly name: string
  readonly time_start?: string // HH:MM:SS
  readonly time_end?: string
  readonly duration?: number // minutes
  readonly location?: Location // { name, address?, lat?, lng?, place_id? }
  readonly cost?: Cost // { amount, currency }
  readonly category?: string
  readonly booked?: boolean
  readonly sort_order: number
}

// useTripContextStore — refresh() re-fetches full trip
async function refresh(
  findWithEverything: (slug: string) => Promise<FullTrip | null>,
): Promise<void>
```

**Risks**:

| Risk                                                       | Likelihood | Mitigation                                                             |
| :--------------------------------------------------------- | :--------- | :--------------------------------------------------------------------- |
| F2.2 not merged before F2.3 starts                         | Medium     | Spec notes branch prerequisite; rebase when ready                      |
| CSS morph animation complexity                             | Low        | Start with simple scale/opacity transition; polish later               |
| `refresh()` requires passing `findWithEverything` callback | Low        | `useItemCrud` captures the repo reference from injection at setup time |

---

## Acceptance Scenarios

```gherkin
Feature: Item CRUD & Editor
  As a trip planner
  I want to create, view, edit, and delete itinerary items
  So that I can build and refine my day-by-day plan

  Background:
    Given a trip "japan-2026" exists with Day 1 containing items:
      | name             | type     | time_start | cost_amount | cost_currency |
      | Lunch at Ichiran | meal     | 11:30      | 1200        | JPY           |
      | Senso-ji Temple  | activity | 14:00      |             |               |
    And I am viewing the trip detail page for "japan-2026"

  Rule: Viewing item details

    Scenario: Open modal card from item row
      When I tap on the "Lunch at Ichiran" item row
      Then a centered modal card appears with a dimmed backdrop
      And the card displays name "Lunch at Ichiran", type "meal", time "11:30", cost "1200 JPY"

    Scenario: Dismiss modal card via backdrop
      Given the modal card is open for "Lunch at Ichiran"
      When I tap the dimmed backdrop
      Then the modal card closes

    Scenario: Dismiss modal card via Escape key
      Given the modal card is open for "Lunch at Ichiran"
      When I press the Escape key
      Then the modal card closes

  Rule: Editing items via full editor

    Scenario: Open full editor from modal card
      Given the modal card is open for "Lunch at Ichiran"
      When I tap the "Edit" button
      Then the card morphs into a full-screen editor
      And all fields are pre-populated from the item

    Scenario: Edit and save an item
      Given the full editor is open for "Lunch at Ichiran"
      When I change the name to "Ramen at Ichiran"
      And I change the cost amount to 1500
      And I tap "Save"
      Then the editor closes
      And the day-by-day view shows "Ramen at Ichiran" with cost "1500 JPY"

    Scenario: Save button is disabled when form is clean
      Given the full editor is open for "Lunch at Ichiran"
      Then the "Save" button is disabled

    Scenario: Save button is disabled when name is empty
      Given the full editor is open for "Lunch at Ichiran"
      When I clear the name field
      Then the "Save" button is disabled

    Scenario: Validation rejects end time before start time
      Given the full editor is open for "Lunch at Ichiran"
      When I set time_start to "14:00" and time_end to "12:00"
      Then a validation error is shown for the time fields
      And the "Save" button is disabled

  Rule: Creating items

    Scenario: Create item from day card plus button
      When I tap the "+" button on Day 1's expanded card
      Then the full editor opens in create mode
      And the day is pre-filled as Day 1

    Scenario: Save a new item
      Given the full editor is open in create mode for Day 1
      When I enter name "Dinner at Gonpachi"
      And I select type "meal"
      And I tap "Save"
      Then the editor closes
      And Day 1 shows "Dinner at Gonpachi" at the end of its item list

    Scenario: Create item from global FAB
      When I tap the global floating action button
      Then the full editor opens in create mode
      And the day selector is empty
      And the "Save" button is disabled until a day is selected

  Rule: Deleting items

    Scenario: Delete an item with inline confirmation
      Given the modal card is open for "Senso-ji Temple"
      When I tap "Delete"
      Then the delete button transforms into "Cancel" and "Confirm Delete" buttons
      When I tap "Confirm Delete"
      Then the modal closes
      And "Senso-ji Temple" no longer appears in Day 1

    Scenario: Cancel delete returns to normal card
      Given the modal card is open for "Senso-ji Temple"
      When I tap "Delete"
      And I tap "Cancel"
      Then the card returns to its normal state with the "Delete" button

  Rule: Discarding unsaved changes

    Scenario: Close editor with unsaved changes triggers confirmation
      Given the full editor is open for "Lunch at Ichiran"
      And I have changed the name to "Modified Name"
      When I tap the back button
      Then an inline "Discard changes?" confirmation appears

    Scenario: Confirm discard closes editor without saving
      Given the discard confirmation is showing
      When I tap "Discard"
      Then the editor closes
      And the item name remains "Lunch at Ichiran"

    Scenario: Cancel discard returns to editor
      Given the discard confirmation is showing
      When I tap "Cancel"
      Then the editor remains open with my unsaved changes
```

---

## Task Breakdown

| ID   | Task                                                                                   | Priority | Dependencies | Status  |
| :--- | :------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Rebase `feature/119` onto `epic/3` after F2.2 is merged                                | High     | F2.2 merge   | pending |
| T2   | Implement `useItemForm` composable (form state, dirty tracking, validation, toPayload) | High     | T1           | pending |
| T2.1 | Unit tests for `useItemForm`                                                           | High     | T2           | pending |
| T3   | Implement `useItemCrud` composable (create/update/delete + store refresh)              | High     | T1           | pending |
| T3.1 | Unit tests for `useItemCrud`                                                           | High     | T3           | pending |
| T4   | Implement `ItemModal.vue` — card state (read-only modal with backdrop)                 | High     | T2, T3       | pending |
| T4.1 | Implement `ItemModal.vue` — editor state (full-screen form)                            | High     | T4           | pending |
| T4.2 | Implement morph animation (card to editor transition)                                  | Med      | T4.1         | pending |
| T4.3 | Implement inline delete confirmation on card                                           | High     | T4           | pending |
| T4.4 | Implement discard confirmation on editor                                               | High     | T4.1         | pending |
| T4.5 | Component tests for `ItemModal` (card, editor, delete, discard flows)                  | High     | T4.4         | pending |
| T5   | Modify `ItemRow.vue` — add click emit to open modal                                    | High     | T4           | pending |
| T6   | Modify `DayCardExpanded.vue` — add "+" button with create emit                         | High     | T4.1         | pending |
| T7   | Modify `TripDetailView.vue` — mount ItemModal, add global FAB, wire events             | High     | T5, T6       | pending |
| T8   | E2E tests (Playwright): view, edit, create, delete flows                               | High     | T7           | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on F2.2 day-by-day view rendering
- [ ] `useItemForm` unit tests cover validation rules (name required, time ordering, non-negative cost)
- [ ] `useItemCrud` unit tests verify repository calls and store refresh
- [ ] Component tests cover card state, editor state, delete confirmation, discard confirmation
- [ ] E2E tests cover the full create/edit/delete user journeys
- [ ] Branch rebased onto `epic/3` with F2.1 + F2.2 code present

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (F2.3 section)
- GitHub issue: #119
- GitHub PR: #123
- Parent epic: #3 (Epic 2: Itinerary Planner)
- F2.1 (Trip Context Store): PR #116, merged to `epic/3-epic-itinerary-planner`
- F2.2 (Day-by-Day View): PR #118, branch `feature/117-feature-f2-2-day-by-day-view`

---

_Authored by: Clault KiperS 4.6_
