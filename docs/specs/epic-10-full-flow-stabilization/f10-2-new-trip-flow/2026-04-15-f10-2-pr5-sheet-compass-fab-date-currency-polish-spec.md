# F10.2 PR5 — Sheet, Compass, FAB, Date, Currency Polish (Spec)

- **Issue**: #158 (task) / #149 (feature) / #144 (epic)
- **Branch**: `task/158-task-ui-f10-2-pr5-sheet-compass-fab-date-currency-polish`
- **Parent spec**: `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-stabilization-spec.md` §PR 5
- **Prior PRs in F10.2**: #156 (PR1), #157 (PR2), #159 (PR3), #160 (PR4)

## Overview

**Feature name**: F10.2 PR5 — Sheet, compass, FAB, date, and currency polish

**User story**: As a trip planner using the new-trip flow, I want the FAB, date fields, currency handling, bottom sheet, and map chrome to feel unified and predictable, so I can plan a trip without UI rough edges distracting from the content.

**Problem statement**: The final polish items on F10.2 are unresolved — FAB reads weakly over the TravelYearWaveform, `NewTripModal.vue` still uses native `type="date"` fields that block typed parsing, `AppShell.vue` hard-codes `home_currency: 'USD'` on trip creation while Settings exposes no matching control, the sheet still snaps to rigid detents, and map chrome positioning is split between `TripDetailView.vue` and `TripMapSurface.vue`. Together these block Epic 10's exit criteria for the new-trip walkthrough.

**Out of scope**

- Map tools / overlays / POI search (PR4 — M10-M14).
- Onboarding wiring and granularity (PR3).
- Trip state propagation (PR2), map lifecycle (PR1).
- Natural-language date parsing beyond `today`, `tomorrow`, `+Nd` (no `next friday`).
- Cross-currency conversion / re-aggregation of mixed-currency bookings or budget totals. PR5 removes hard-coded USD fallbacks and fixes the default-currency path; it does not introduce a new conversion UX.
- BDD step definitions (project-wide gap, not a PR5 blocker).

## Success Condition

PR5 is complete when:

- The TravelYearWaveform FAB reads clearly above the waveform at every scroll position.
- A shared `DateField` component replaces the native date inputs in `NewTripModal.vue`, accepts free-text entry with liberal parsing, opens its picker on click or focus, and reverts cleanly on invalid input.
- Settings exposes a base-currency control backed by the existing `usePreferencesStore().defaultHomeCurrency`, and new trips are seeded from that preference instead of a literal `'USD'`.
- Trip-detail Bookings/Budget surfaces stop hard-coding USD and use `trip.home_currency` as their default display currency. Row-level explicit `cost_currency` remains authoritative unless a converted summary is intentionally implemented.
- The trip-detail bottom sheet free-drags between handle-peek and full-viewport, with no snap animation on pointer release, and restores to a bucketed height on reopen.
- The compass and map tools never overlap at any sheet height, with `TripMapSurface.vue` as the single owner of right-rail positioning via the existing `sheetHeightPx` prop.
- Vitest coverage exists for the date parser, the Settings/AppShell currency path, the sheet bucketing logic, and the right-rail positioning rules. Existing F10.2 tests still pass.

## Open Questions

| #   | Question           | Owner | Blocking? |
| --- | ------------------ | ----- | --------- |
| —   | None at spec time. | —     | No        |

## Scope (MoSCoW)

### Must

- **M15 — FAB shadow above TravelYearWaveform**
  - Deeper drop-shadow on the FAB element in `TravelYearWaveform.vue` so it visually clears the waveform SVG at any scroll position. CSS-only change; no layout or API impact.
  - Acceptance: FAB has a legible shadow outline against the waveform in both light and dark themes; no regression to FAB click target.

- **M16 — Date field accepts typed input with smart parsing**
  - New shared component `src/components/DateField.vue` (Vue 3 + TypeScript).
  - Accepted formats (liberal): ISO `YYYY-MM-DD`; `DD/MM/YYYY`; `MM/DD/YYYY` (disambiguation: first pattern that parses to a valid date wins, with a locale bias toward the app default); `DD Mon YYYY`; `Mon DD YYYY`; relative `today`, `tomorrow`, `+Nd` (integer N); partial `M/D` or `D/M` coerced to the current year.
  - Parser lives in `src/components/dateField/parseDate.ts` and uses `date-fns` primitives (`parse`, `format`, `isValid`, `addDays`). Exported return type: `{ ok: true, date: Date } | { ok: false }`.
  - On blur or Enter: parse value → if ok, emit `update:modelValue` with ISO string; if not, revert to last known-good value and show inline hint "Couldn't read that date" for 2s.
  - Emits: `update:modelValue: string` (ISO date), `change: Date`.
  - First integration target is `src/domains/trip/components/NewTripModal.vue`, which is already reused for both create and edit flows. `FormWizardTrip.vue` remains out of scope unless reuse is trivial.
  - Acceptance: every format in the parse matrix produces the expected ISO date; invalid input reverts and shows hint.

- **M17 — Date field opens picker on click anywhere in the field**
  - Full-width invisible click target wraps input + trigger; clicking any part opens the Headless UI `Popover` that hosts the month grid.
  - Acceptance: clicking padding, icon, or text area opens the picker.

- **M18 — Date field auto-opens picker on focus**
  - Focus event (keyboard Tab, programmatic `.focus()`) opens the Popover via its imperative API; blur outside the Popover closes it.
  - Clicking a date in the grid fills the input and closes the Popover.
  - Acceptance: Tab-to-field opens picker; Esc closes it; grid selection closes it.

- **M19 — Settings base-currency dropdown + trip-creation default**
  - Reuse the existing `src/shared/stores/preferences-store.ts`; do **not** introduce a new SQLite `user_prefs` table in PR5.
  - `src/app/views/SettingsView.vue` exposes a dropdown/select bound to `prefs.defaultHomeCurrency`.
  - `src/app/layouts/AppShell.vue` uses `prefs.defaultHomeCurrency` when creating a new trip (`home_currency`), replacing the current hard-coded `'USD'`.
  - Currency options come from one shared source reused across Settings and existing form surfaces. Prefer expanding `COMMON_CURRENCIES` / `CurrencyPicker.vue` or extracting a shared currency-options helper; avoid introducing a second canonical list.
  - Acceptance: changing the dropdown persists across reload; creating a new trip after changing the setting writes that currency into the trip record; existing trips retain their stored `home_currency`.

- **M20 — Trip-detail Bookings/Budget stop hard-coding USD**
  - Verified codebase reality: the trip field is `home_currency` (schema + `PersistedTrip`), not `currency`.
  - In `TripDetailView.vue`, derive a single `displayCurrency` from `context.trip?.home_currency` and use it anywhere the current code falls back to `'USD'`.
  - `SheetBudgetTab.vue` uses that display currency for summary formatting.
  - `SheetBookingsTab.vue` uses `displayCurrency` for totals/defaults, but a booking row's explicit `cost_currency` continues to format that row amount. PR5 must not silently relabel mixed-currency rows as trip currency without conversion.
  - Acceptance: a trip with `home_currency='EUR'` renders budget summary in EUR; booking rows without explicit `cost_currency` render in EUR; changing the Settings base currency only affects new trip creation and other non-trip defaults.

- **M21 — Sheet free-drag within min/max bounds, no snap detents**
  - In `TripDetailView.vue`:
    - Introduce `sheetRestingPx` (or equivalent) separate from the persisted `sheetBucket`. Pointer release keeps the released pixel height in-session; the bucket only exists for reopen/keyboard restore.
    - Remove `closestDetent()` from the pointer-up snap path; the final height stays wherever the pointer released.
    - Drag clamp: `min = 64` (handle peek), `max = viewportHeight()` (full-screen overlay; remove the current `-24` safety margin so the sheet can overlap top chrome).
    - Rename `detent` ref to `sheetBucket` (still typed `SheetDetent` to minimise migration).
    - On pointer-up, compute bucket from the released height ratio: `<= 0.2 → 'peek'`, `> 0.2 && < 0.75 → 'half'`, `>= 0.75 → 'full'`. Persist bucket via existing `preferences.setSheetDetent(slug, bucket)`.
    - On reopen (`getSheetDetent`), map bucket back to a representative px: peek → 96, half → `round(vh * 0.55)`, full → `vh`.
    - Keyboard arrow handling may continue to move between bucket representative heights for accessibility, but pointer drag must not snap on release.
    - `aria-valuenow` should reflect the live height ratio rather than the previous detent enum.
  - No snap animation during drag; no easing on release; height is exactly where the pointer left it until next open.
  - Acceptance: drag releases anywhere between 64 and `vh`, sheet stays there, reopen lands at the bucket representative height.

- **M22 — Compass and map controls never overlap**
  - `TripMapSurface.vue` becomes the single owner of right-side map chrome positioning. It already receives `sheetHeightPx`; use that prop to anchor a `.trip-map-surface__right-rail`.
  - Move the current standalone `CompassRosette` render out of `TripDetailView.vue` and into that rail, alongside the existing `MapLayerControl` trigger/panel. Keep zoom buttons inside `MapLayerControl`; PR5 should reposition existing controls, not duplicate them.
  - Replace the current hard-coded `top-4 right-4` positioning inside `MapLayerControl.vue` with a layout that can live inside the rail and clamp within the available viewport height when expanded.
  - Single `bottom` binding on the rail — the group rises with the sheet by construction.
  - Acceptance: at sheet heights 64 / 25% vh / 55% vh / 90% vh / 100% vh, the collapsed tools pill/panel and compass never overlap the sheet or each other, and the expanded panel stays reachable on short viewports.

### Should

- Vitest coverage:
  - `parseDate` — table-driven over every accepted format + invalid cases.
  - `DateField` + `NewTripModal` integration — click-open, focus-open, Enter/blur parsing, invalid revert.
  - Preferences + trip creation default — Settings persists `defaultHomeCurrency`, and `AppShell` uses it for new trip creation.
  - Sheet bucketing — given released height ratio → bucket; given bucket → representative px; pointer release does not snap.
  - Right-rail / map chrome — `TripMapSurface` anchor tracks `sheetHeightPx + 16`, expanded panel remains reachable.
- Existing specs updated only where detent snap or hard-coded trip creation currency was previously asserted.
- Playwright smoke at the end of the walkthrough exercises sheet drag (low + high), verifies compass/tools do not overlap, and creates a trip after changing Settings currency.

### Could

- Keyboard shortcut to reset sheet to `half` bucket (stretch; not required for M21).
- Date field accepts `yesterday` / `-Nd` (stretch; symmetric with `tomorrow` / `+Nd`).

### Won't

See Out of Scope above.

## Technical Plan

### Affected Components

| File                                                                                          | Change                                                                                     |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/components/DateField.vue`                                                                | NEW — input + Headless UI Popover + month grid (M16-M18)                                   |
| `src/components/dateField/parseDate.ts`                                                       | NEW — liberal parser over `date-fns`                                                       |
| `src/components/dateField/MonthGrid.vue`                                                      | NEW — presentational month grid                                                            |
| `src/components/__tests__/DateField.spec.ts`                                                  | NEW — component + parse matrix tests                                                       |
| `src/domains/trip/components/NewTripModal.vue`                                                | Replace native date inputs with `DateField` in create/edit flow (M16-M18)                  |
| `src/app/views/SettingsView.vue`                                                              | Currency dropdown/control bound to existing preferences store (M19)                        |
| `src/shared/stores/preferences-store.ts`                                                      | Reuse persisted `defaultHomeCurrency`; add tests/guards only as needed (M19, M21)          |
| `src/app/layouts/AppShell.vue`                                                                | Seed new trips with `prefs.defaultHomeCurrency` instead of `'USD'` (M19)                   |
| `src/app/layouts/__tests__/AppShell.spec.ts`                                                  | Cover trip creation currency default (M19)                                                 |
| `src/lib/trkip-format/constants.ts` and/or `src/domains/budget/components/CurrencyPicker.vue` | Reuse or extract a single shared currency-options source (M19)                             |
| `src/domains/itinerary/views/TripDetailView.vue`                                              | Display-currency cleanup (M20), free-drag (M21), remove standalone compass render (M22)    |
| `src/domains/itinerary/components/SheetBookingsTab.vue`                                       | Use trip display currency for totals/defaults while preserving explicit row currency (M20) |
| `src/domains/itinerary/components/SheetBudgetTab.vue`                                         | Use trip display currency for summary formatting (M20)                                     |
| `src/domains/map/components/TripMapSurface.vue`                                               | Own right-rail positioning and consume `sheetHeightPx` as the single chrome offset (M22)   |
| `src/domains/map/components/MapLayerControl.vue`                                              | Render inside the right rail instead of self-positioning at `top-4 right-4` (M22)          |
| `src/domains/map/components/CompassRosette.vue`                                               | Reused as-is, but rendered from the new rail owner (M22)                                   |
| `src/domains/trip/components/TravelYearWaveform.vue`                                          | FAB shadow depth (M15)                                                                     |
| `src/domains/trip/components/__tests__/NewTripModal.spec.ts`                                  | NEW — date-field integration tests (M16-M18)                                               |

### Existing Utilities to Reuse

- `preferences.getSheetDetent` / `setSheetDetent` — `src/shared/stores/preferences-store.ts` (keep API surface; semantics shift from "snap target" to "restore bucket")
- `SheetDetent` type — same file
- `defaultHomeCurrency` persistence — already lives in `src/shared/stores/preferences-store.ts`
- Trip store field `currentTrip.home_currency` — authoritative trip-level currency
- Headless UI `Popover` / `PopoverButton` / `PopoverPanel` — already in deps
- `NewTripModal.vue` — already shared by create/edit flows, so date-field rollout has one integration point
- `COMMON_CURRENCIES` / `CurrencyPicker.vue` — existing currency-option sources to reuse rather than duplicating
- `MapLayerControl.vue` — already owns zoom buttons; PR5 should reposition existing controls rather than reimplement them
- Budget service `refreshRates(baseCurrency)` — already accepts a base (no change needed)

### Codebase Alignment (verified)

- Trip currency is `home_currency` in the schema and `PersistedTrip`; there is no `trip.currency` field today.
- Settings persistence already exists via `usePreferencesStore` + localStorage.
- New trip creation currently hard-codes `home_currency: 'USD'` in `src/app/layouts/AppShell.vue`.
- `CompassRosette.vue` is already presentational; the positioning split lives in `TripDetailView.vue` and `MapLayerControl.vue` / `TripMapSurface.vue`.

### New Dependency

- `date-fns` — tree-shakable; only `parse`, `format`, `isValid`, `addDays`, `startOfMonth`, `endOfMonth`, `eachDayOfInterval` are imported.

### Risks

| Risk                                                                                        | Mitigation                                                                                                                        |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Liberal date parser mis-disambiguates `04/05/2026` across locales                           | Document precedence order; cover both interpretations with tests; prefer ISO in auto-emitted values                               |
| Reusing `defaultHomeCurrency` changes a persisted app-wide preference                       | Keep the existing storage key/path; update only the Settings UI and trip-creation call site so old stored values continue to work |
| Mixed-currency booking rows could be misrepresented if totals are blindly relabelled        | Keep row-level `cost_currency` authoritative; do not silently relabel mixed-currency rows without conversion                      |
| Bucket mapping on reopen surprises users who released sheet at an extreme                   | Pick bucket thresholds (0.2 / 0.75) that match the old detent ratios so behaviour is familiar                                     |
| Free-drag implementation accidentally snaps because "resting px" and "bucket" share one ref | Separate in-session resting height from persisted reopen bucket and cover both paths with tests                                   |
| Right-rail group height exceeds viewport on small screens                                   | Clamp the rail/panel with `max-height` + internal scrolling so the expanded tools panel stays reachable                           |

## Acceptance Scenarios

```gherkin
Feature: F10.2 PR5 — Sheet, compass, FAB, date, currency polish

Scenario: FAB reads above the waveform
  Given the Trips view is scrolled so the FAB overlaps TravelYearWaveform
  Then the FAB has a drop shadow distinguishable from the waveform

Scenario: Date field — ISO typed input
  Given an empty DateField
  When I type "2026-04-15" and press Enter
  Then the field emits "2026-04-15"

Scenario: Date field — liberal format
  When I type "15 Apr 2026" and blur the field
  Then the field emits "2026-04-15"

Scenario: Date field — relative input
  When I type "+3d" and blur
  Then the field emits today's date plus three days in ISO form

Scenario: Date field — invalid input reverts
  Given the field holds "2026-04-15"
  When I type "banana" and blur
  Then the field reverts to "2026-04-15"
  And shows an inline hint "Couldn't read that date"

Scenario: Date field — picker opens on click anywhere
  When I click the field padding (not the input text)
  Then the picker Popover opens

Scenario: Date field — picker opens on focus
  When I Tab into the field
  Then the picker Popover opens

Scenario: Settings — currency dropdown persists
  Given I am on the Settings page
  When I select "EUR" and reload the app
  Then the Settings page shows "EUR" selected

Scenario: New trip creation uses the Settings currency
  Given I set the Settings base currency to "EUR"
  When I create a new trip
  Then the trip is saved with home currency "EUR"

Scenario: Bookings — display currency follows trip home currency
  Given a trip with home currency "GBP"
  When I open the trip's Bookings tab
  Then booking totals render with the GBP symbol

Scenario: Bookings — explicit row currency remains authoritative
  Given a trip with home currency "GBP"
  And a booking row with explicit cost currency "JPY"
  When I open the trip's Bookings tab
  Then that row renders with the JPY symbol

Scenario: Sheet — free-drag to arbitrary height
  Given the trip detail sheet is at bucket "half"
  When I drag the handle upward and release partway between half and full
  Then the sheet stays at the released height
  And the sheet performs no snap animation

Scenario: Sheet — bucket persistence
  Given I released the sheet at 80% of viewport height
  When I leave the view and return
  Then the sheet opens at the "full" bucket representative height

Scenario: Sheet — min bound
  When I drag the handle all the way down
  Then the sheet stops at the handle-peek height (64px)

Scenario: Sheet — max bound
  When I drag the handle all the way up
  Then the sheet covers the full viewport

Scenario: Compass does not overlap controls — sheet low
  Given the sheet is at peek bucket
  Then the compass, map tool buttons, and zoom controls stack in the right rail without overlap

Scenario: Compass does not overlap controls — sheet high
  Given the sheet is at full bucket
  Then the right-rail group rises above the sheet
  And its children remain stacked without overlap
```

## Task Breakdown

| ID  | Task                                                                                                          | Priority | Depends on   |
| --- | ------------------------------------------------------------------------------------------------------------- | -------- | ------------ |
| T1  | Install `date-fns`; add to `package.json`                                                                     | P0       | —            |
| T2  | `parseDate` module + unit test matrix                                                                         | P0       | T1           |
| T3  | `MonthGrid.vue` presentational component                                                                      | P0       | T1           |
| T4  | `DateField.vue` wiring parser + Popover + MonthGrid + emits + hint                                            | P0       | T2, T3       |
| T5  | Integrate `DateField` into `NewTripModal.vue` create/edit flow                                                | P0       | T4           |
| T6  | DateField + NewTripModal specs (click-open, focus-open, blur-revert)                                          | P0       | T5           |
| T7  | Shared currency-options source (reuse/expand existing constants or `CurrencyPicker`)                          | P0       | —            |
| T8  | `SettingsView` currency control bound to `prefs.defaultHomeCurrency`                                          | P0       | T7           |
| T9  | `AppShell` new-trip creation uses `prefs.defaultHomeCurrency`                                                 | P0       | T8           |
| T10 | AppShell / preferences specs for persisted trip-creation currency                                             | P0       | T9           |
| T11 | `TripDetailView` — remove hard-coded USD fallbacks and derive `displayCurrency` from `trip.home_currency`     | P0       | —            |
| T12 | `SheetBookingsTab` / `SheetBudgetTab` formatting updates for display currency + explicit row overrides        | P0       | T11          |
| T13 | `TripDetailView` — remove detent snap, add bounds clamp, bucket mapping, separate resting px                  | P0       | —            |
| T14 | Preferences / TripDetailView tests for bucket round-trip and no-snap release                                  | P0       | T13          |
| T15 | `TripMapSurface` owns right rail; move standalone compass out of `TripDetailView`                             | P0       | T13          |
| T16 | `MapLayerControl` positioning update inside the right rail                                                    | P0       | T15          |
| T17 | `TravelYearWaveform` FAB shadow CSS                                                                           | P0       | —            |
| T18 | Update existing specs asserting hard-coded USD, snap, or fixed compass position                               | P0       | T9, T13, T16 |
| T19 | Playwright smoke: create trip after changing currency; drag sheet low + high; assert no compass/tools overlap | P1       | T9, T16      |
| T20 | Self-review, `gitnexus_detect_changes`, PR body update, push                                                  | P1       | all          |

## Exit Criteria

- [ ] All Must-Have Gherkin scenarios pass (Vitest unit/component + Playwright smoke).
- [ ] `npm run test` green; existing F10.2 tests unchanged or intentionally updated with diff justified.
- [ ] `gitnexus_impact` run on every modified exported symbol; no ignored HIGH/CRITICAL warnings.
- [ ] `gitnexus_detect_changes` confirms scope matches the Affected Components table.
- [ ] Manual smoke on dev server: FAB visibility, date typing (all formats), Settings currency persistence, new trip creation currency, Bookings/Budget display currency, sheet free-drag bounds, compass/tools position at each bucket.
- [ ] No new migration is required unless implementation explicitly chooses one after inspection.
- [ ] PR #158 description updated with summary and test plan.

## References

| Ref                       | Link / Path                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Parent spec               | `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-stabilization-spec.md` §PR 5         |
| Walkthrough               | `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-happy-path-walkthrough.md`           |
| PR4 spec (sibling format) | `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-14-f10-2-pr4-map-tools-popups-search-spec.md` |
| Task issue                | #158                                                                                                                  |
| Feature issue             | #149                                                                                                                  |
| Epic issue                | #144                                                                                                                  |
| Prior PRs                 | #156 (PR1), #157 (PR2), #159 (PR3), #160 (PR4)                                                                        |

---

_Authored by: Clault KiperS 4.6_
