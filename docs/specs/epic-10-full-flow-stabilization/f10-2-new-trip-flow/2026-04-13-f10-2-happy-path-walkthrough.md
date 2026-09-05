---
title: F10.2/F10.3 New Trip Flow — Happy Path Walkthrough
date: 2026-04-13
updated: 2026-09-05
last_validated: 2026-09-05
status: living
purpose: Manual QA and browser-regression script
scenario: Plan a one-day trip around Singapore.
---

# F10.2/F10.3 Happy Path Walkthrough

This is the closeout regression gate for the new-trip flow. F10.3 replaced the
old checklist onboarding card with day scaffolding, a first-drop map prompt, and
an unscheduled-place swimlane. The steps below describe the current product,
not the superseded checklist flow.

## Setup

- Run `npm run dev` or serve a fresh production build.
- Use a new browser profile or clear site data, including the service worker,
  IndexedDB/OPFS, `localStorage`, and `sessionStorage`.
- Open DevTools and preserve console output. Treat any uncaught error or WebGL
  context-loss message as a failure.
- Start on `/` with no trips.
- In Settings, set **Base currency** to `SGD`, then return to Trips.

## Steps

### 1. Inspect the Trips canvas

- **Action:** Observe the bottom navigation and world canvas.
- **Expect:** The black circular `+` FAB sits on the tab-bar border above the
  waveform; the Field Journal and Trips/Settings navigation are usable.

### 2. Open the radial fan

- **Action:** Activate the `+` FAB.
- **Expect:** The plus rotates into `×`; the fan exposes **New Trip** and
  **Import**. Both actions are keyboard- and screen-reader-reachable while the
  fan is open.

### 3. Open New Trip

- **Action:** Choose **New Trip**.
- **Expect:** The fan closes and a modal opens with the name focused, dates
  defaulted to today and tomorrow, and Create disabled until the form is valid.

### 4. Enter a same-day trip

- **Action:** Enter `Singapore Day Trip`; set both dates to today. Test direct
  keyboard input and open one date picker from the field surface.
- **Expect:** The same-day range is accepted and Create becomes enabled.

### 5. Create the trip

- **Action:** Choose **Create trip**.
- **Expect:** The modal closes, the trip persists, and the router opens
  `/trips/:slug`. The banner shows `Singapore Day Trip` and today's date.

### 6. Verify the initial planning surface

- **Action:** Observe the detail view.
- **Expect:** The map remains the full canvas; map tools start collapsed; the
  compass stays in the right rail above the sheet; Plan is active; exactly one
  Day 1 row already exists and is briefly highlighted. There is no stale
  checklist onboarding card.

### 7. Drop the first place

- **Action:** Follow **Tap anywhere to drop your first destination** and tap an
  unobstructed map point.
- **Expect:** A persistent user pin and initial destination are created. The
  sheet rises, Plan stays active, and `Pinned place 1` appears in the
  **Unscheduled** swimlane.

### 8. Assign the place to Day 1

- **Action:** Choose **Day 1** on the unscheduled row.
- **Expect:** The row leaves Unscheduled, an itinerary item named
  `Pinned place 1` appears on Day 1, the pin becomes an itinerary pin, and
  first-trip guidance is marked complete.

### 9. Exercise item planning

- **Action:** Expand Day 1, add another item, edit it, save it, and reload.
- **Expect:** Both items remain on Day 1. Invalid name or reversed-time input is
  rejected, and cancel/discard paths do not mutate persisted data.

### 10. Switch sheet tabs

- **Action:** Choose Bookings, Budget, then Plan.
- **Expect:** The same MapLibre canvas remains mounted and keeps its viewport.
  No `WebGL context was lost` message appears.

### 11. Verify currency and management entry points

- **Action:** In Bookings, open **Add booking** and return. In Budget, choose
  **Set up budget**, then cancel.
- **Expect:** Both management flows are reachable from the map-first sheet and
  default to `SGD`; neither redirects to a removed list screen.

### 12. Free-drag the sheet

- **Action:** Drag the resize handle up and down and release it between the old
  peek/half/full positions.
- **Expect:** The sheet parks at the released height rather than snapping. The
  map resizes without recentering, and the compass/map controls remain above the
  sheet without overlap.

### 13. Exercise map tools and POI search

- **Action:** Open map tools, select Food, and Search. Then close the panel.
- **Expect:** Results render as pins/list rows, or **No places found** appears
  inline. Errors are non-blocking, overlays have a close path, and outside-click
  or Escape dismisses supported overlays.

### 14. Switch planning granularity

- **Action:** Expand the Plan scrubber and select Hour, Trip, then Day.
- **Expect:** Each view renders functional content and returning to Day retains
  the day expansion state.

## Pass Criteria

- All 14 steps complete without uncaught console errors.
- No WebGL context loss occurs.
- A same-day trip produces exactly one persisted day; reload creates no
  duplicate day numbers.
- The flow reaches create → scaffold → pin → assign → item → booking → budget.
- The selected base currency propagates to Bookings and Budget.
- No action depends on a removed Cards/List or legacy booking/budget route.

## Latest Manual Validation

Validated on 2026-09-05 against a production preview in a fresh isolated
Chromium profile at 1440 × 1000.

| Step | Result | Evidence                                                                                                                 |
| ---: | :----: | ------------------------------------------------------------------------------------------------------------------------ |
|    1 |  Pass  | Empty Trips canvas, Field Journal, waveform, bottom navigation, and border-mounted FAB rendered without overlap.         |
|    2 |  Pass  | Radial fan exposed New Trip and Import; both SVG actions entered the accessibility tree with `tabindex="0"`.             |
|    3 |  Pass  | New-trip modal focused Name, supplied today/tomorrow defaults, and kept Create disabled initially.                       |
|    4 |  Pass  | Direct date input accepted the same-day range; the field-surface calendar opened and Create became enabled.              |
|    5 |  Pass  | The trip persisted and routed to its slug with the expected banner and date.                                             |
|    6 |  Pass  | Map-first Plan surface rendered one highlighted Day 1, collapsed tools, and no checklist card.                           |
|    7 |  Pass  | A real map click created Destination 1 and `Pinned place 1` in Unscheduled.                                              |
|    8 |  Pass  | Day 1 assignment removed Unscheduled, created the itinerary item, and persisted first-trip completion.                   |
|    9 |  Pass  | A second item passed create/edit/save/reload; empty-name, reversed-time, cancel, and discard paths behaved correctly.    |
|   10 |  Pass  | Plan/Bookings/Budget tab switches retained one marked MapLibre canvas and produced no context loss.                      |
|   11 |  Pass  | Booking and budget setup entry points opened from the sheet and both inherited `SGD`; cancel/back returned to the sheet. |
|   12 |  Pass  | The sheet parked at the released 59% height after free drag; the map, compass, and tool rail stayed clear.               |
|   13 |  Pass  | Food search completed with inline `No places found.` feedback and the tools panel closed normally.                       |
|   14 |  Pass  | Hour, Trip, and Day rendered functional content; Day retained its expanded state on return.                              |

The trip still contained exactly one Day 1 and two persisted items after reload.
The browser console and page-error logs were empty, with no WebGL context-loss
message.

The run found and fixed two visual/product gaps before passing: the first-drop
prompt was centered behind the sheet, and new booking forms did not inherit the
trip currency. Playwright now asserts both the prompt/sheet geometry and the
booking currency default.

## Automated Coverage

`tests/e2e/new-trip-guided.spec.ts` exercises the deterministic form of this
walkthrough against the production preview. It stubs only external map-style and
POI responses, asserts database state at each transition, watches browser and
page errors, verifies canvas identity across tab switches, and tests free sheet
drag plus Hour/Day/Trip rendering.

The manual run remains required before merging Epic 10 because it also checks
motion, visual overlap, pointer feel, and the real browser storage stack.

## History

- 2026-04-13: Initial walkthrough surfaced the 22-item F10.2 punch list.
- 2026-04-27: F10.3 replaced checklist onboarding with guided map planning.
- 2026-09-05: Script reconciled to current behavior and automated as an E2E gate.
