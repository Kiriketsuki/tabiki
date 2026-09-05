# F10.2 New Trip Flow — Stabilization Spec

**Feature:** `f10-2-new-trip-flow-stabilization`
**Epic:** 10 — Full Flow Stabilization (issue #144, PR #146, branch `epic/10-full-flow-stabilization`)
**Date:** 2026-04-13
**Status:** Implemented; Epic 10 closeout validation in progress

> **Current-contract note:** F10.3 superseded the checklist onboarding actions
> described in M5–M8 with automatic inclusive day scaffolding, a direct first-map
> drop, and an unscheduled-place swimlane. The reconciled 14-step contract is in
> `2026-04-13-f10-2-happy-path-walkthrough.md`.

## Context

Manual walkthrough of the F10.2 new-trip happy path (plan a 1-day Singapore trip) on 2026-04-13 surfaced a 22-item punch list. The user can create a trip via FAB → modal → TripDetailView, but every post-creation interaction is broken, stubbed, or janky. The most severe finding is that `TripMapSurface` unmounts/remounts on every tab switch (confirmed by `WebGL context was lost` console errors), causing map re-renders and viewport jumps. Onboarding actions ("Pin first destination", "Add day & items") are pure stubs. Granularity toggle (Hour/Day/Trip) has no handlers. Map tools popups have no close/dismiss paths and stack modally. Date input UX is rigid. Base currency is hardcoded to USD.

The stabilization epic must restore the happy path end-to-end before Epic 6 (Live Trip Mode) can proceed.

## User Story

As a trKip Planner user, I can go from the Trips view to a fully planned 1-day trip (with dates, a pinned destination, a day, itinerary items, and a budget) without hitting blockers, stale state, or broken controls — so the new-trip flow is trustworthy on both the happy path and near-path variants.

## Success Condition

This feature is complete when a user can complete the reconciled 14-step walkthrough script (`2026-04-13-f10-2-happy-path-walkthrough.md`) end-to-end with zero console errors, all 22 original punch-list items resolved or intentionally superseded, and no map-first management dead ends.

## Scope (MoSCoW)

### Must Have — delivered across five themed PRs

**PR 1 — Map lifecycle (keystone)**

- [M1] `TripMapSurface` does not unmount on tab switch. No `WebGL context was lost` in console. (#20)
- [M2] Map viewport stable across Plan/Bookings/Budget tab switches. (#10)
- [M3] Map viewport stable across sheet detent changes (resize only, no recenter). (#8)

**PR 2 — Trip state propagation**

- [M4] `TripDetailView` banner subtitle reads actual trip dates from the store, not a "set dates to begin" placeholder. (#5)
- [M5] `TripEmptyOnboarding` derives step list from actual trip state — filters out completed steps. Hides entirely when all done. (#5)

**PR 3 — Onboarding wiring + granularity**

- [M6] "Pin first destination" activates pin-drop mode (cursor crosshair, next map click drops pin, Esc cancels). (#6)
- [M7] "Add day & items" creates Day 1 in the itinerary store and switches Plan tab to show it. (#7)
- [M8] Plan tab exposes a persistent "Add day" affordance when trip has zero days. (#9)
- [M9] Granularity Hour and Trip buttons fully functional — each mode has a working view implementation. (#21)

**PR 4 — Map tools popups & search**

- [M10] All map-tools overlays/popups follow a single dismissible-overlay contract: X close button, tap-outside dismiss, Esc dismiss, z-index never blocks actionable controls. (#17, #18)
- [M11] Discovery status banner only appears after a search has been run. (#15)
- [M12] Mapillary token warning is inline non-blocking (or hidden when no token configured). (#19)
- [M13] POI Search button functional. (#22, #16)
- [M14] Map tools panel has consistent vertical spacing between sections. (#14)

**PR 5 — Sheet, compass, FAB, date, currency polish**

- [M15] FAB has deeper drop shadow so it reads above the TravelYearWaveform. (#1)
- [M16] Date field accepts direct keystroke editing with smart parsing. (#2)
- [M17] Date field opens picker on click anywhere in the field. (#3)
- [M18] Date field auto-opens picker on focus. (#4)
- [M19] Settings page exposes a base-currency dropdown. Pinned top: SGD, USD, GBP, EUR, JPY, CNY, KRW. Full ISO 4217 list below. (#11)
- [M20] Bookings and Budget read trip currency → fall back to user base currency. (#11)
- [M21] Sheet is free-drag within min/max bounds — no snap detents. (#12)
- [M22] Compass and map controls never overlap at any sheet height. (#13)

### Should Have

- Unit tests for each PR updating/adding Vitest coverage on changed components.
- Preserve existing F10.2 tests (`tests/unit/domains/trip/NewTripModal.spec.ts`, radial fab, empty state).

### Could Have

- Per-trip currency override on creation/edit modal (in addition to user default).
- Additional prose-level BDD scenarios for F10.2. The full flow is enforced by the production-preview Playwright walkthrough, while Cucumber gates the cross-domain behavior.

### Won't Have

- New features beyond restoring the documented flow.
- Refactors unrelated to the 22 items.
- Changes to Epic 5 Budget internals beyond currency read path.
- Epic 6/7/8 work.

## Technical Plan

### Affected Components

| PR  | Files (primary)                                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `src/domains/itinerary/views/TripDetailView.vue`, `src/domains/itinerary/components/SheetPlanTab.vue`, `src/domains/map/components/TripMapSurface.vue`, sheet container component |
| 2   | `src/domains/itinerary/views/TripDetailView.vue`, `src/domains/itinerary/components/TripEmptyOnboarding.vue`, trip-context store                                                  |
| 3   | `src/domains/map/*` (pin-drop composable), `src/domains/itinerary/*` (day creation, granularity views), `src/domains/itinerary/components/SheetPlanTab.vue`                       |
| 4   | `src/domains/map/components/TripMapSurface.vue`, `src/domains/map/components/StreetLevelViewerPanel.vue`, tools-panel popup components                                            |
| 5   | `RadialFab.vue`, `NewTripModal.vue`, Settings view + user-preferences store, sheet container, compass component                                                                   |

### Root-cause hypotheses (to verify in PR 1 exploration)

- **#20 map unmount:** `TripMapSurface` likely rendered inside a tab pane that uses `v-if` rather than `v-show`, OR inside a subtree keyed on tab id. Fix: hoist map to sibling of sheet in `TripDetailView`.
- **#8 detent jump:** map container may receive size changes via transform rather than flex resize. Fix: ensure container uses layout sizing, call `map.resize()` on dimension change without recentering.
- **#5 stale state:** `TripEmptyOnboarding` has static step array (`src/domains/itinerary/components/TripEmptyOnboarding.vue:10`). Fix: accept `trip` prop, compute steps.

### Data Model Changes

- User preferences: add `baseCurrency: string` (ISO 4217, default `SGD` or locale-derived).
- Trip: optional `currency?: string` override (nullable column migration).
- Itinerary day: no change required.

### Risks

| Risk                                                  | Mitigation                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------ |
| PR 1 map hoist cascades into sheet/detent regressions | Run walkthrough after PR 1; regression test for tab-switch + detent-drag |
| PR 3 Hour/Trip views balloon scope                    | Split into (3a) onboarding wiring, (3b) granularity views if needed      |
| Date picker library adds bundle weight                | Measure build delta; hand-roll if > 30KB gzipped                         |
| Currency migration breaks existing trips              | `trip.currency` nullable, falls back to user default                     |

## Acceptance Scenarios

```gherkin
Feature: F10.2 stabilized new-trip happy path

  Scenario: Create a 1-day Singapore trip (happy path)
    Given the user is on the Trips view
    When the user taps the FAB, taps "+ NEW TRIP", enters "Singapore Day Trip", sets dates to today, taps Create
    Then the router pushes to "/trips/singapore-day-trip"
    And the banner shows the trip name and date range
    And the onboarding card shows only remaining steps
    And no console errors are present

  Scenario: Tab switching does not unmount the map
    Given a trip detail view is open
    When the user switches between Plan, Bookings, Budget tabs
    Then the map remains mounted at the same viewport
    And no WebGL context loss error appears

  Scenario: Pin first destination enters pin-drop mode
    When the user taps "Pin first destination"
    Then the map cursor becomes crosshair and sheet collapses
    When the user taps a map point
    Then a destination pin is dropped and pin-drop mode exits

  Scenario: Add day creates Day 1
    When the user taps "Add day & items"
    Then Day 1 is created and the Plan tab displays it

  Scenario: Granularity Hour, Day, Trip views all render
    When the user selects each granularity mode
    Then each mode renders its view

  Scenario: Map tools popup is dismissible
    Given a map tools popup is shown
    Then it has an X, dismisses on tap-outside, and dismisses on Esc

  Scenario: POI search returns results or inline empty state
    When the user selects a category and taps Search
    Then pins appear or an inline no-results message shows

  Scenario: Base currency is read from settings
    Given the user set base currency to SGD
    When opening Bookings or Budget on a trip with no override
    Then amounts display in SGD

  Scenario: Sheet drags freely
    When the user drags the sheet header
    Then it follows the pointer without snapping and parks where released
    And compass never overlaps map controls

  Scenario: Date field accepts direct input
    When the user clicks anywhere in a date field
    Then the picker opens
    When the user types "apr 15"
    Then the field parses to 2026-04-15
```

## Task Breakdown

| ID   | PR  | Task                                                         | Deps  |
| ---- | --- | ------------------------------------------------------------ | ----- |
| T1   | 1   | Investigate + fix map unmount root cause (#20)               | —     |
| T1.1 | 1   | Verify cascade for #8 and #10, add regression test           | T1    |
| T2   | 2   | Make `TripEmptyOnboarding` reactive to trip state (#5)       | T1    |
| T2.1 | 2   | Fix banner subtitle in `TripDetailView`                      | T2    |
| T3   | 3   | Pin-drop composable + wire to onboarding (#6)                | T2    |
| T3.1 | 3   | Day 1 creation + persistent "Add day" button (#7, #9)        | T3    |
| T3.2 | 3   | Implement Hour view                                          | T3.1  |
| T3.3 | 3   | Implement Trip view (#21)                                    | T3.2  |
| T4   | 4   | Dismissible-overlay contract (#17, #18)                      | T3    |
| T4.1 | 4   | Gate discovery banner (#15)                                  | T4    |
| T4.2 | 4   | Mapillary token warning (#19)                                | T4    |
| T4.3 | 4   | POI search button + z-index (#16, #22)                       | T4.1  |
| T4.4 | 4   | Tools panel spacing (#14)                                    | T4.3  |
| T5   | 5   | FAB shadow (#1)                                              | T4    |
| T5.1 | 5   | Date click-anywhere + auto-open (#3, #4)                     | T5    |
| T5.2 | 5   | Date direct-input smart parsing (#2)                         | T5.1  |
| T5.3 | 5   | Settings currency dropdown + user prefs (#11, M19)           | T5    |
| T5.4 | 5   | Bookings/Budget currency read path (#11, M20)                | T5.3  |
| T5.5 | 5   | Sheet free-drag (#12)                                        | T5    |
| T5.6 | 5   | Compass/controls collision (#13)                             | T5.5  |
| T6   | —   | Run full walkthrough script end-to-end on merged epic branch | T5.\* |

## Exit Criteria

- [x] The 22 original must-have items pass or are explicitly superseded by F10.3.
- [x] Current cross-domain Cucumber scenarios execute in the default CI gate; superseded itinerary contracts are tagged `@legacy`.
- [x] F10.2/F10.3 component and service tests pass.
- [x] The production-preview walkthrough fails on console errors or `WebGL context was lost`.
- [x] Base-currency and guided-planning settings persist across sessions.
- [x] Booking and budget management are reachable from the map-first sheet.
- [ ] Final `gitnexus detect-changes` confirms the closeout scope.
- [ ] A real-browser manual run completes all 14 steps.

## References

| Link                                             | Purpose                            |
| ------------------------------------------------ | ---------------------------------- |
| `2026-04-13-f10-2-new-trip-flow-design.md`       | Original F10.2 design              |
| `2026-04-13-f10-2-happy-path-walkthrough.md`     | Manual QA script (regression gate) |
| `docs/visual-explainer/f10-2-new-trip-flow.html` | Visual storyboard                  |
| Epic #144 / PR #146                              | Stabilization epic tracking        |

## Known Debt — Carry to PR2+

These items are not blocking today. They were surfaced during the PR #156 council review (`2026-04-13-182551-council-merge-pr-156-map-lifecycle.md`) and must be addressed by the PR indicated.

1. **Padding merge pattern (`TripMapSurface.vue:291`)** — The current watcher writes a full `PaddingOptions` object: `map?.setPadding({ bottom: height ?? 0 })`. MapLibre's `setPadding` replaces the entire object, so any `top`/`left`/`right` values set by other code would be silently zeroed. If PR2–PR5 introduces compass or zoom-control offsets that use MapLibre padding, convert to a read-merge before writing:

   ```ts
   const current = map.getPadding()
   map.setPadding({ ...current, bottom: height ?? 0 })
   ```

   No other `setPadding` calls exist in `src/` today (confirmed at merge of PR1), so there is no current regression.

2. **O1 — `setPadding` at pointer-move frequency (`TripMapSurface.vue:288-293`)** — During a sheet drag, `sheetHeightPx` updates on every `pointermove` (~120 Hz on high-refresh screens). MapLibre coalesces renders via `requestAnimationFrame`, so there is no functional regression, but 120 JS-side `setPadding` calls per second through Vue reactive machinery is real overhead on low-end Android. If profiling shows jank, consider a `requestAnimationFrame`-gated write in the watcher. Track for PR5 (sheet polish).

3. **O2 — Camera shift at detent snap (`TripDetailView.vue:107-109`, `TripDetailView.vue:485`)** — On pointer-up, `dragCurrentPx` clears instantly so `sheetHeightPx` snaps to the new detent in the same tick, while the sheet's CSS `transition: height 180ms ease` (`TripDetailView.vue:485`) animates over 180ms. The watcher calls `map.setPadding({ bottom })` immediately, causing a visible canvas shift (max ~70px) out of sync with the sheet animation. Geographic centre is preserved (M3 "resize only, no recenter" is technically met). Fix for PR5: distinguish snap vs. live drag in the prop API and call `map.easeTo({ padding: { bottom: height }, duration: 180 })` for snap, `map.setPadding()` for live drag.

## Verification

1. Run `npm run dev` for the manual walkthrough.
2. Execute the saved walkthrough script in a fresh browser profile.
3. Run `npm run test:all` against the production-preview configuration.
4. Inspect the browser console — zero uncaught or WebGL context-loss errors.
5. Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`.
6. Push the validated epic branch and wait for all PR checks; do not release from the closeout task.

---

_Authored by: Clault KiperS 4.6_
