# F10.2 PR4 — Map Tools Popups + Search (Spec)

- **Issue**: #155 (task) / #149 (feature) / #144 (epic)
- **Branch**: `task/155-task-map-f10-2-pr4-map-tools-popups-search`
- **Parent spec**: `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-stabilization-spec.md` §PR 4
- **Prior PRs in F10.2**: #156 (PR1), #157 (PR2), #159 (PR3)

## Overview

**Feature name**: F10.2 PR4 — Map tools popups and search polish

**User story**: As a trip planner using the map, I want overlays, the discovery banner, the Mapillary warning, POI Search, and panel spacing to feel consistent and functional, so I can discover and save places without friction.

**Problem statement**: The map tools panel and its popups have accumulated inconsistencies. Overlays dismiss differently (some lack X, some lack Esc), the discovery banner is visible before any search runs, the Mapillary warning reads as developer jargon, POI Search has wiring gaps between `MapLayerControl` and the pin store, and section spacing inside the tools panel is uneven. These together block Epic 10 exit criteria.

**Out of scope**

- Sheet / FAB / compass / date / currency polish (PR5 — M15–M22).
- Additional search providers beyond Overpass.
- Changes to pin save/persist model beyond reusing the existing PinBottomSheet flow.
- BDD step definitions (project-wide gap, not a PR4 blocker).

## Success Condition

PR4 is complete when:

- Every map-tools overlay dismisses via X / tap-outside / Esc and never occludes actionable controls.
- The discovery status banner only appears after a search has been run, and then reflects live state (loading / results / empty / error).
- The Mapillary warning shows only inside `StreetLevelViewerPanel`, uses user-friendly copy, and is hidden when a token is configured.
- The POI Search button, from keystroke to result pin + synced panel list, works end-to-end and gracefully handles empty/error cases.
- `MapLayerControl` sections use a single shared spacing rule.
- Vitest coverage is added for the new composables, banner state machine, and warning visibility. Existing F10.2 tests still pass.

## Open Questions

| #   | Question           | Owner | Blocking? |
| --- | ------------------ | ----- | --------- |
| —   | None at spec time. | —     | No        |

## Scope (MoSCoW)

### Must

- **M10 — Dismissible overlay contract**
  - New composable `src/domains/map/composables/use-dismissible-overlay.ts` with signature `({ isOpen, onClose, rootRef, dismissOn? })`. Wires Esc keydown (attached on open, removed on close), tap-outside via `rootRef`, returns a `close` handler for X buttons.
  - Refactor `MapLayerControl.vue`, `StreetLevelViewerPanel.vue`, `PinBottomSheet.vue` to consume it. X buttons and transitions preserved; only behaviour wiring changes.
  - Z-index audit: overlays must sit below the FAB and tab bar. Reuse design tokens; introduce `--z-overlay` if absent and apply consistently.
  - Acceptance: each overlay closes via all three inputs; no overlay covers the FAB or tab bar.

- **M11 — Discovery banner gating**
  - Introduce `hasSearched: boolean` and `lastSearchState: 'idle' | 'loading' | 'results' | 'empty' | 'error'`. Prefer lifting into `use-pin-store.ts` for shared access; fall back to local state in `TripMapSurface.vue` if the store scope feels wrong on inspection.
  - Banner hidden while `idle`. Flips on first `searchPois` call. Copy per state: loading → "Searching…", results → "{n} places", empty → "No places match", error → "Search failed — tap to retry".
  - `clearPoiSearch` resets back to `idle` only on explicit user clear (not on panel collapse).
  - Acceptance: banner invisible on fresh load; correct copy for each state after searches.

- **M12 — Mapillary warning (user-friendly, inline)**
  - Remove any non-`StreetLevelViewerPanel` Mapillary warning banners.
  - Inline block inside `StreetLevelViewerPanel`, shown only when `mapillaryToken` is empty. Copy: "Street-level photos aren't available yet." Link: "Set up in Settings →" routing to the Settings token anchor.
  - When a token is present, the block is not rendered. Remove developer-facing `"Set VITE_MAPILLARY_TOKEN …"` from user-visible paths.
  - Acceptance: warning hidden with token, user-friendly copy without token, no dev jargon in UI.

- **M13 — POI Search functional**
  - New composable `src/domains/map/composables/use-poi-search.ts` — thin wrapper over `pinStore.searchPois` (which already calls `OverpassClient.search`). Exposes `results`, `loading`, `error`, `run(submission)`, `clear()`.
  - Wire `MapLayerControl`'s `@search` and `@clear` through `TripMapSurface` to the composable; audit and close any gaps in the current wiring.
  - Render results **both** as temporary search-result pins on the map (distinct style from saved pins, via existing `use-poi-layer` or a new `searchResultSource` variant) **and** as a synced list inside `MapLayerControl` (new section below the search input; rows show name + category + distance).
  - Tap a list row → fly map to pin and open `PinBottomSheet` with a "Save to trip" action (reuse existing save flow in `use-pin-store`).
  - Clear wipes both list and pins and returns M11 state to `idle`.
  - Acceptance: submit → pins + list → tap row → fly + sheet → save path works; clear resets everything.

- **M14 — Panel spacing**
  - Top of `MapLayerControl.vue` script: `const SECTION_SPACING = 'py-4 space-y-3'` (or token equivalent). Apply to every section wrapper. Remove ad-hoc margins.
  - Acceptance: every section uses identical padding and gap.

### Should

- Vitest coverage:
  - `use-dismissible-overlay` — Esc calls close; outside click calls close; listener removed on close.
  - `use-poi-search` — happy path, empty result, error propagation, clear resets state.
  - Banner state machine — transitions for each trigger.
  - Mapillary warning visibility — with and without token.
- Existing tests (`NewTripModal.spec.ts`, radial FAB, empty state) keep passing.

### Could

- Debounce on `update:searchQuery` (200 ms) to prevent flicker.
- Keyboard navigation within results list (↑/↓/Enter).

### Won't

See Out of Scope above.

## Technical Plan

### Affected Components

| File                                                     | Change                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `src/domains/map/composables/use-dismissible-overlay.ts` | NEW — composable (M10)                                                         |
| `src/domains/map/composables/use-poi-search.ts`          | NEW — composable (M13)                                                         |
| `src/domains/map/components/MapLayerControl.vue`         | Overlay contract, results list, `SECTION_SPACING` constant (M10, M13, M14)     |
| `src/domains/map/components/StreetLevelViewerPanel.vue`  | Overlay contract + inline Mapillary warning (M10, M12)                         |
| `src/domains/map/components/PinBottomSheet.vue`          | Overlay contract (M10)                                                         |
| `src/domains/map/components/TripMapSurface.vue`          | Banner state (M11), POI search wiring (M13), remove dev Mapillary string (M12) |
| `src/domains/map/stores/use-pin-store.ts`                | Expose `lastSearchState` if state is lifted here                               |
| `src/domains/map/composables/use-poi-layer.ts`           | Optional — distinct `searchResultSource` variant                               |
| `src/domains/map/components/__tests__/*.spec.ts`         | New test files                                                                 |

### Existing Utilities to Reuse

- `OverpassClient.search` — `src/domains/map/services/OverpassClient.ts:195`
- `pinStore.searchPois` — already wired from `TripMapSurface.vue:360`
- `buildMapillaryWebUrl` — already imported in `StreetLevelViewerPanel.vue`
- Existing PinBottomSheet save path

### Risks

| Risk                                                                            | Mitigation                                                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Refactoring three overlays at once regresses existing behaviour                 | Land `use-dismissible-overlay` unit tests first; refactor one overlay at a time                         |
| Lifting search state into pin store touches Epic 3 code outside this PR's remit | Keep state local to `TripMapSurface` if pin store scope feels wrong after reading; decide on inspection |
| Search result pins visually clash with discovery heatmap                        | Distinct marker style + z-order; reuse existing accent token                                            |
| Mapillary warning anchor to Settings doesn't exist                              | Confirm settings route; if missing, link to Settings root and add anchor in a trivial edit              |

## Acceptance Scenarios

```gherkin
Feature: Map tools popups and search polish (F10.2 PR4)

Scenario: Dismissible overlay — Esc
  Given the map layer control panel is open
  When I press Esc
  Then the panel closes

Scenario: Dismissible overlay — tap outside
  Given the street-level viewer panel is open
  When I tap the map canvas outside the panel
  Then the panel closes

Scenario: Dismissible overlay — X button
  Given the pin bottom sheet is open
  When I tap the X close control
  Then the sheet closes

Scenario: Discovery banner hidden before search
  Given the map is freshly loaded
  Then the discovery status banner is not visible

Scenario: Discovery banner shows after search
  Given the map is freshly loaded
  When I submit a POI search that returns 12 results
  Then the discovery status banner shows "12 places"

Scenario: Discovery banner — empty result
  When I submit a POI search that returns zero results
  Then the banner shows "No places match"

Scenario: Discovery banner — error
  When the POI search request fails
  Then the banner shows "Search failed — tap to retry"

Scenario: Mapillary warning hidden when token present
  Given VITE_MAPILLARY_TOKEN is configured
  When I open the street-level viewer panel
  Then no Mapillary warning is visible

Scenario: Mapillary warning user-friendly when no token
  Given VITE_MAPILLARY_TOKEN is not configured
  When I open the street-level viewer panel
  Then I see "Street-level photos aren't available yet." with a "Set up in Settings →" link

Scenario: POI search — functional end-to-end
  Given I have entered a query and pressed Search
  Then temporary result pins render on the map
  And the same results list renders inside MapLayerControl
  When I tap a list row
  Then the map flies to that pin and PinBottomSheet opens with a Save to trip action

Scenario: POI search — clear
  Given POI search results are visible
  When I tap the Clear button
  Then result pins and the list are cleared
  And the discovery banner returns to idle

Scenario: Tools panel spacing
  When I open MapLayerControl
  Then every section uses the same vertical padding and gap
```

## Task Breakdown

| ID  | Task                                                                 | Priority | Depends on |
| --- | -------------------------------------------------------------------- | -------- | ---------- |
| T1  | `use-dismissible-overlay` composable + unit tests                    | P0       | —          |
| T2  | Refactor `MapLayerControl` to T1; z-index audit                      | P0       | T1         |
| T3  | Refactor `StreetLevelViewerPanel` to T1                              | P0       | T1         |
| T4  | Refactor `PinBottomSheet` to T1                                      | P0       | T1         |
| T5  | Banner state machine + wiring in `TripMapSurface`                    | P0       | —          |
| T6  | Mapillary warning: remove old banner, add inline user-friendly block | P0       | —          |
| T7  | `use-poi-search` composable + unit tests                             | P0       | —          |
| T8  | Wire composable through `TripMapSurface`; result pins on map         | P0       | T7         |
| T9  | Results list in `MapLayerControl`; row-tap fly + PinBottomSheet      | P0       | T7, T8     |
| T10 | `SECTION_SPACING` constant + refactor sections                       | P0       | T2         |
| T11 | Remaining Vitest coverage (banner, warning)                          | P1       | T5, T6     |
| T12 | Self-review, `gitnexus_detect_changes`, push                         | P1       | all        |

## Exit Criteria

- All Must-Have Gherkin scenarios pass (unit/component tests where possible).
- `pnpm test` green; existing F10.2 tests unchanged or intentionally updated.
- `gitnexus_impact` run on every modified exported symbol; no ignored HIGH/CRITICAL warnings.
- `gitnexus_detect_changes` confirms scope.
- Manual smoke on dev server: open/close each overlay via X, tap-outside, Esc; run a POI search, clear it; toggle token env.
- PR #158 description updated with summary and test plan.

## References

| Ref           | Link / Path                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| Parent spec   | `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-stabilization-spec.md` §PR 4 |
| Task issue    | #155                                                                                                          |
| Feature issue | #149                                                                                                          |
| Epic issue    | #144                                                                                                          |
| Prior PRs     | #156 (PR1), #157 (PR2), #159 (PR3)                                                                            |

---

_Authored by: Clault KiperS 4.6_
