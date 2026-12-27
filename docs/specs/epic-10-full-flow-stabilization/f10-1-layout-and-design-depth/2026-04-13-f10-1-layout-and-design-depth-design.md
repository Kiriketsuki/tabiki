# Feature: F10.1 · Layout & Design Depth

**Status:** Implemented; closeout validation in progress on Epic 10.

> **Supersession note:** This document preserves the approved F10.1 design. Later
> slices intentionally replaced rigid sheet detents with free-drag behavior,
> restored modal item CRUD instead of inline/popover editing, and retained day
> cards rather than making `DayInkStrip` the primary editor. Current acceptance
> is encoded in `features/design`, `features/trip`, and `tests/e2e`.

## Overview

**User Story**: As a trKip Planner user, I want the app to always surface the map as the primary canvas and present a consistent, tactile "parchment + graph" shell so that planning feels like using a well-made field journal instead of a generic dashboard.

**Problem**: Today the bottom tab bar vanishes above 1024px and is replaced by a desktop sidebar; the parchment texture token is defined in `tokens.css` but every page repaints an opaque background over it; the `/trips/:slug` screen shows a cards/list toggle plus a small map panel (the user calls it the "list editor") instead of a map-first canvas; the `/map` route is a dead-end tab; and the waveform, ink-line day strip, compass rosette, and ambient paper marks called for in `.impeccable.md` were never built.

**Out of Scope**:

- Rewriting map tile rendering, map interactions, or MapLibre style (map surface is reused as-is; only overlays change).
- Backend schema / migration changes — this is a UI and IA sweep.
- Touching Live Trip Mode, Cloud Sync, or Sharing epics.
- Deleting `DayList`, `ItemListFallbackView`, or `MapResizablePanel` source files in this PR — they become unreferenced and are removed in a follow-up.
- A Settings redesign beyond applying the paper texture + ambient marks.
- Desktop-specific layout tuning past "the mobile layout works at 1440px" — a dedicated desktop pass is future work.

---

## Success Condition

> This feature is complete when a user on any viewport sees a full-width bottom tab bar on every screen, lands on a world-map Trips list with a draggable Field Journal card and a bottom waveform strip, opens a trip into a full-viewport map with a three-detent sheet containing Plan / Bookings / Budget tabs (no Cards/List toggle, no "list editor" heading), and the Playwright e2e suite asserts all of the above plus non-empty body texture, compass rosette presence, and the absence of the old sidebar at 375 / 768 / 1440 px.

---

## Open Questions

| #   | Question                     | Raised By | Resolved |
| :-- | :--------------------------- | :-------- | :------- |
| —   | None at spec-authoring time. | —         | [x]      |

---

## Scope

### Must-Have

- **Shell — bottom tab bar always visible**: the tab bar renders at the bottom of every viewport width, full-width. Acceptance: at 375 / 768 / 1440 px the `.tab-bar` element is present, positioned at the bottom edge, and the desktop sidebar is not rendered.
- **Paper texture globally applied**: `--texture-bg` is painted on `html, body`; page-level view wrappers do not paint an opaque `--color-bg`; cards, sheets, modals, and popovers remain opaque (`--color-card`). Acceptance: computed `background-image` on `<body>` is non-empty; `TripsView`, `SettingsView`, and `TripDetailView` do not set a solid background on their root element.
- **Trips list at `/` — world canvas + Field Journal card + waveform strip**: a world-map background with trip pins (orange = planning, blue = upcoming, grey = past); a draggable, collapsible Field Journal card (default top-left, last position persisted per device) holds continent and tag filter chips (AND-composed) plus a scrollable trip list; a bottom waveform strip anchored above the tab bar shows trip markers across all-time, snaps to the current year by default, exposes zoom controls (all-time / yr / 6mo), and brushing the waveform filters the card list. Pin ↔ row highlighting is two-way. Acceptance: the route renders `FieldJournalCard`, `TravelYearWaveform`, and no Cards/List toggle; filters compose with AND; pin tap scrolls the matching row into view.
- **Trip detail at `/trips/:slug` — map-first sheet**: `<TripMapSurface>` fills the viewport; parchment banner overlays top-left, compass rosette top-right; a bottom sheet with three detents (peek / half / full) holds tabs `Plan · Bookings · Budget`. Plan is a trip-centric vertical scroll with one continuous ink line across all days (today highlighted), a horizontal waveform at the top of the half/full detents, and the viewport scrubber (`D3 · 06:00 → 18:00` collapsed, drag-track + zoom expanded). Bookings is a grouped list (flights / lodging / transport / activities) with a running total. Budget is a progress bar plus category breakdown. Acceptance: the route does not render the Cards/List toggle, the `ItemListFallbackView`, or the `MapResizablePanel`; the banner and rosette are visible; the sheet exposes all three tabs.
- **Deprecated routes redirect**: `/trips/:slug/bookings` and `/trips/:slug/budget` redirect to `/trips/:slug?sheet=bookings` and `?sheet=budget`; `/map` is removed from the router (any existing links fall back to `/`). Acceptance: visiting the old URLs lands on the trip detail route with the correct sheet tab active.
- **Item tap / add — inline expand, escalate to popover**: tapping a row in the day strip expands it in place with quick fields (title, time, duration, category, brief notes). A chevron on the inline row escalates to a popover anchored to the row showing location, coordinates, attached bookings, long notes, and delete / move / schedule actions. Acceptance: inline expand is the default affordance; the popover appears only on escalation; no full-sheet takeover for basic edits.
- **Curves pass — all four hand-drawn surfaces**: horizontal waveform used both inside the trip sheet and the trips-list strip; vertical ink-line day strip replaces day cards; compass rosette overlays the map and rotates with bearing; ambient contour-line SVG marks appear in empty corners of Trips and Settings, dashed or waved dividers replace straight 1px rules on section breaks. Acceptance: each surface renders the SVG markup and matches tokens from `.impeccable.md`.
- **Playwright e2e spec**: a single spec boots the dev server and asserts items (1)–(7) at 375 / 768 / 1440 px, captures screenshots into `playwright-report/`, and fails if `<body>`'s computed `background-image` is empty, if the Cards/List toggle is rendered anywhere, if the "List Editor" heading appears, or if `<TripMapSurface>` does not fill the viewport on `/trips/portugal-sample`.

### Should-Have

- Collapsed Field Journal card shrinks to a floating header tab showing the count and the current scrubber window so the globe can breathe.
- Destination pins on the world canvas use the same category colours as in the trip detail ink strip (category consistency across scales).
- Keyboard shortcuts for detent transitions (peek/half/full) on desktop.

### Nice-to-Have

- Drag-reorder items directly inside the day strip.
- Quick-zoom from the waveform window to the map viewport ("see that week on the map").
- Per-trip compass rosette variant that subtly matches the trip's palette.

---

## Technical Plan

**Affected Components**

| Area              | File(s)                                                                                                                                                                                                                                                                                                                                                         | Change                                                                                                                                                       |
| :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell             | `src/app/layouts/AppShell.vue`                                                                                                                                                                                                                                                                                                                                  | Remove desktop sidebar block + 1024px media query; tab bar always full-width bottom.                                                                         |
| Router            | `src/app/router.ts`                                                                                                                                                                                                                                                                                                                                             | Delete `/map` route; add redirect guards for `/trips/:slug/bookings` and `/trips/:slug/budget` → `?sheet=…`.                                                 |
| Tokens / base CSS | `src/styles/tokens.css`, `src/styles/base.css`                                                                                                                                                                                                                                                                                                                  | Move `--texture-bg` application to `html, body`.                                                                                                             |
| Page wrappers     | `src/domains/trip/views/TripsView.vue`, `src/app/views/SettingsView.vue`, `src/domains/itinerary/views/TripDetailView.vue`, form wizard views                                                                                                                                                                                                                   | Strip opaque `var(--color-bg)` from view roots.                                                                                                              |
| Trips list        | `src/domains/trip/views/TripsView.vue` (rewrite)                                                                                                                                                                                                                                                                                                                | World map canvas host, pins, Field Journal card mount, waveform strip mount.                                                                                 |
| Trip detail       | `src/domains/itinerary/views/TripDetailView.vue` (rewrite)                                                                                                                                                                                                                                                                                                      | Remove Cards/List toggle, `ItemListFallbackView`, `MapResizablePanel`; mount `<TripMapSurface>` fullscreen, overlay banner + rosette, mount sheet with tabs. |
| New components    | `src/domains/trip/components/FieldJournalCard.vue`, `TravelYearWaveform.vue`, `src/domains/map/components/CompassRosette.vue`, `src/domains/itinerary/components/DayInkStrip.vue`, `SheetPlanTab.vue`, `SheetBookingsTab.vue`, `SheetBudgetTab.vue`, `ItemInlineEditor.vue`, `ItemExpandedPopover.vue`, `src/shared/ui/AmbientContour.vue`, `DashedDivider.vue` | Implement the approved mockup components.                                                                                                                    |
| Preferences       | `src/domains/trip-data/stores/preferences.ts` (or equivalent)                                                                                                                                                                                                                                                                                                   | Persist Field Journal card position + collapsed state; deprecate `tripViewMode`.                                                                             |

**Data Model Changes**

- None to SQL schema. New UI-state keys in the preferences store:
  - `trips.fieldJournal.position` (`{x, y}`, per-device).
  - `trips.fieldJournal.collapsed` (`boolean`).
  - `trips.waveform.window` (`{startYear, endYear}` or `"current"`).
  - `trip.sheet.detent` (`"peek" | "half" | "full"`, per-trip).
  - Remove `trip.viewMode`.

**API Contracts**

- None. All changes are client-side UI and routing.

**Dependencies**

- No new npm packages anticipated. Drag behaviour for the Field Journal card is implemented with native pointer events; MapLibre already handles world map rendering for the trips list.

**Risks**

| Risk                                                             | Likelihood | Mitigation                                                                                                                                       |
| :--------------------------------------------------------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| World map at `/` adds tile-load cost / offline failure surface.  | Medium     | Reuse existing MapLibre style; add a plain-parchment fallback layer when tiles fail; keep the Field Journal card fully functional without tiles. |
| Sheet gesture conflicts with MapLibre pan on the trip view.      | Medium     | Reserve the top `44px` of the sheet (grab handle) as the drag surface; delegate interior scroll to the sheet body; pointer-events tuning.        |
| Deleting Cards/List toggle breaks deep links / saved state.      | Low        | Router redirects cover `/bookings` and `/budget`; stale `viewMode` preference is ignored gracefully.                                             |
| Performance of ink-line strip with 50+ items over a 30-day trip. | Low        | Virtualise the scroll inside the sheet body; keep SVG paths segment-per-day, not one giant path.                                                 |
| Compass rosette rotating with bearing fights MapLibre rotate UI. | Low        | Rosette is presentational only; listen to `map.on("rotate")` and apply CSS transform.                                                            |
| Playwright run time balloons on three viewports + screenshots.   | Low        | Keep spec count minimal (one spec, three viewport projects); capture one screenshot per viewport.                                                |

---

## Acceptance Scenarios

```gherkin
Feature: F10.1 · Layout & Design Depth

  As a trKip Planner user
  I want the app to keep the map primary and the shell consistent
  So that planning always feels like a field journal, not a dashboard

  Background:
    Given the dev server is running
    And a trip "portugal-sample" exists in the local database

  Rule: The bottom tab bar is always visible

    Scenario Outline: Tab bar renders at the bottom on every viewport
      Given the viewport is <width> pixels wide
      When the user visits "/"
      Then the ".tab-bar" element is visible
      And it is anchored to the bottom edge
      And it spans the full width
      And no "aside.sidebar" is rendered

      Examples:
        | width |
        | 375   |
        | 768   |
        | 1440  |

  Rule: The parchment texture is painted on body

    Scenario: Body carries the texture token
      When the user visits "/"
      Then the computed "background-image" on the "<body>" element is non-empty
      And the "TripsView" root element does not set a solid "background-color"

  Rule: Trips list uses the world canvas + Field Journal card

    Scenario: Root renders the split trips list
      When the user visits "/"
      Then a world-map canvas is rendered behind the tab bar
      And a "FieldJournalCard" is rendered with filter chips and a trip list
      And a "TravelYearWaveform" strip is rendered above the tab bar
      And the "Cards" and "List" toggle is not present anywhere

    Scenario: Continent and tag filters AND-compose
      Given the trips include a "#road-trip" trip in Europe and one in Asia
      When the user selects the "Europe" continent chip and the "#road-trip" tag
      Then the list shows only the European road trip

    Scenario: Pin tap scrolls the row into view
      Given three trip pins are visible on the world canvas
      When the user taps the "Japan" pin
      Then the "Japan" row is highlighted and scrolled into view inside the card

    Scenario: Field Journal card drag position persists
      When the user drags the Field Journal card 200px to the right
      And the user reloads the page
      Then the card appears at the dragged position

  Rule: Trip detail is map-first

    Scenario: Trip detail renders full-viewport map + sheet
      When the user visits "/trips/portugal-sample"
      Then "TripMapSurface" fills the viewport
      And a parchment banner is overlaid at the top-left
      And a "CompassRosette" is overlaid at the top-right
      And the bottom sheet exposes the tabs "Plan", "Bookings", and "Budget"
      And no heading with text "List Editor" is rendered
      And the Cards/List toggle is not rendered

    Scenario: Deprecated bookings route redirects to the sheet
      When the user navigates to "/trips/portugal-sample/bookings"
      Then the URL becomes "/trips/portugal-sample?sheet=bookings"
      And the Bookings tab is the active sheet tab

    Scenario: Deprecated budget route redirects to the sheet
      When the user navigates to "/trips/portugal-sample/budget"
      Then the URL becomes "/trips/portugal-sample?sheet=budget"
      And the Budget tab is the active sheet tab

    Scenario: Deprecated global map route is gone
      When the user navigates to "/map"
      Then the router redirects to "/"

  Rule: Item tap expands inline, escalates to popover

    Scenario: Tap expands the row in place
      Given the sheet is at the half detent
      When the user taps the "Fushimi Inari" item in the day strip
      Then the row expands inline with title, time, duration, category, and notes fields

    Scenario: Expand chevron opens the popover
      Given an item row is inline-expanded
      When the user taps the "expand" chevron on the row
      Then a popover is anchored to the row
      And it shows the item's location, coordinates, attached bookings, and delete / move / schedule actions

  Rule: Hand-drawn surfaces render

    Scenario: All four curve surfaces are present
      When the user visits "/trips/portugal-sample"
      Then a horizontal "TravelYearWaveform"-class SVG renders inside the sheet
      And a vertical "DayInkStrip" SVG renders for each day in the Plan tab
      And a "CompassRosette" SVG is overlaid on the map
      When the user visits "/"
      Then ambient contour-line SVGs render in empty corners of the Trips screen
```

Gherkin files to author (one per rule domain, under `features/<domain>/`):

- `features/shell/bottom-tab-always.feature`
- `features/trip/trips-list-filters.feature`
- `features/trip/trip-map-canvas.feature`
- `features/itinerary/item-inline-to-popover.feature`
- `features/design/curves-present.feature`

---

## Task Breakdown

| ID  | Task                                                                                                                                                                                                         | Priority | Dependencies    | Status  |
| :-- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- | :-------------- | :------ |
| T1  | Shell: strip desktop sidebar from `AppShell.vue`; tab bar always bottom full-width                                                                                                                           | High     | None            | pending |
| T2  | Router: delete `/map`; add redirect guards for `/trips/:slug/bookings` and `/budget` to `?sheet=` query                                                                                                      | High     | None            | pending |
| T3  | Texture: move `--texture-bg` painting to `html, body`; strip `var(--color-bg)` from view roots (`TripsView`, `SettingsView`, `TripDetailView`, form wizards)                                                 | High     | None            | pending |
| T4  | New component: `CompassRosette.vue` (pure SVG, rotates via MapLibre bearing prop)                                                                                                                            | High     | None            | pending |
| T5  | New component: `DayInkStrip.vue` (SVG ink line + dots + NOW rule, reads items-by-day)                                                                                                                        | High     | None            | pending |
| T6  | New component: `ItemInlineEditor.vue` (inline row expansion with quick fields)                                                                                                                               | High     | T5              | pending |
| T7  | New component: `ItemExpandedPopover.vue` (escalated detail popover anchored to row)                                                                                                                          | High     | T6              | pending |
| T8  | New component: `SheetPlanTab.vue` (trip-centric scroll wrapper, waveform + scrubber + DayInkStrip list)                                                                                                      | High     | T5, T6          | pending |
| T9  | New component: `SheetBookingsTab.vue` (grouped list + total)                                                                                                                                                 | High     | None            | pending |
| T10 | New component: `SheetBudgetTab.vue` (progress bar + breakdown)                                                                                                                                               | High     | None            | pending |
| T11 | Trip detail rewrite: `TripDetailView.vue` mounts `<TripMapSurface>` fullscreen, overlays banner + rosette, mounts sheet with three tabs; drop Cards/List toggle, `ItemListFallbackView`, `MapResizablePanel` | High     | T4, T8, T9, T10 | pending |
| T12 | New component: `TravelYearWaveform.vue` (all-time waveform with trip markers + year window + scrubber)                                                                                                       | High     | None            | pending |
| T13 | New component: `FieldJournalCard.vue` (draggable, collapsible, continent + tag filters, scrollable trip rows; pointer-event drag + persisted position)                                                       | High     | None            | pending |
| T14 | Trips list rewrite: `TripsView.vue` mounts world-map canvas, trip pins, `FieldJournalCard`, `TravelYearWaveform` strip                                                                                       | High     | T12, T13        | pending |
| T15 | Preferences store: add Field Journal position + collapsed, waveform window, sheet detent; drop `tripViewMode`                                                                                                | High     | None            | pending |
| T16 | New components: `AmbientContour.vue`, `DashedDivider.vue`; drop into empty corners of Trips + Settings, replace straight dividers                                                                            | Med      | T3              | pending |
| T17 | BDD `.feature` files in `features/<domain>/` covering every rule above                                                                                                                                       | Med      | T1–T14          | pending |
| T18 | Playwright e2e spec `tests/e2e/f10-1-layout.spec.ts` asserting viewports, texture, no toggle, no sidebar, full-canvas map, rosette, banner, tabs; three viewport projects at 375 / 768 / 1440                | High     | T1–T14          | pending |
| T19 | Manual dev-server QA at `/` and `/trips/portugal-sample` across viewports; capture one screenshot per viewport into `playwright-report/`                                                                     | High     | T18             | pending |
| T20 | Update `CLAUDE.md` Active Epics table if needed; run `npx gitnexus analyze` to re-index                                                                                                                      | Med      | all             | pending |

---

## Exit Criteria

- [ ] All Must-Have scenarios pass in CI (Playwright + Cucumber.js).
- [ ] No regressions on Trips list filtering, booking detail navigation, or map pan/zoom.
- [ ] `gitnexus_detect_changes({scope: "staged"})` reports only the expected files before commit.
- [ ] No `<aside class="sidebar">` rendered at any viewport above 375 px.
- [ ] Computed `background-image` on `<body>` is non-empty across both themes.
- [ ] Field Journal card drag position survives a page reload.
- [ ] `/map`, `/trips/:slug/bookings`, `/trips/:slug/budget` redirects verified manually.
- [ ] Lighthouse accessibility score does not drop vs. `main` on the two rewritten views.
- [ ] `.impeccable.md` tokens are the only source of colour/typography values used in new components (no ad-hoc hex or unscoped oklch literals).

---

## References

- Epic: `docs/specs/epic-10-full-flow-stabilization/` (PR #146, branch `epic/10-full-flow-stabilization`).
- Brainstorm mockups: `docs/specs/epic-10-full-flow-stabilization/f10-1-layout-and-design-depth/assets/mockups/` (see `README.md` for evolution).
- Design language source of truth: `.impeccable.md` (repo root).
- Project-wide design doc: `docs/specs/project/2026-03-22-trkip-planner-design.md`.
- Related past mockup set that informed `.impeccable.md`: `.brainstorm/1998436-1776053756/content/mobile-map-first.html`, `waveform-v6.html`, `vertical-timeline.html`.

---

_Authored by: Clault KiperS 4.6_
