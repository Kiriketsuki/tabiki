---
title: F10.2 New Trip Flow — Happy Path Walkthrough Script
date: 2026-04-13
status: living
purpose: Manual QA script — replay after fixes to verify happy path is restored.
scenario: Plan a 1-day trip around Singapore.
---

# F10.2 Happy Path Walkthrough

A guided manual test script for the new-trip flow. Run after fixes land to verify
the path is unblocked end-to-end. Each step states the action and the expected
observable outcome.

## Setup

- Dev server running.
- Start on the Trips view (Field Journal).
- Fresh state preferred (no existing trips).

## Steps

### 1. Trips view
- **Action:** Observe bottom-right of the tab bar.
- **Expect:** Black circular `+` FAB resting on the tab-bar border, casting a
  visible shadow above the waveform.

### 2. Open the radial fan
- **Action:** Tap the FAB.
- **Expect:** Plus rotates 135° into ×, fan sweeps up over 420ms, exposing
  `+ NEW TRIP` (left slice) and `IMPORT ↑` (right slice).

### 3. Choose New Trip
- **Action:** Tap `+ NEW TRIP`.
- **Expect:** Fan collapses, NewTripModal appears with name field focused,
  start/end date pills defaulting to today → tomorrow, Cancel + Create buttons.
  Create disabled.

### 4. Fill the form
- **Action:** Type `Singapore Day Trip` in name. Set start = today, end = today
  (same-day trip).
  - Direct keyboard editing of dates should work.
  - Clicking anywhere on a date field should open the picker.
- **Expect:** Create becomes enabled. Same-day range accepted.

### 5. Create
- **Action:** Tap Create Trip.
- **Expect:** Modal closes. Trip persists. Router pushes to `/trips/:slug`.
  TripDetailView renders with banner showing `Singapore Day Trip · 2026-04-13 → 2026-04-13`.

### 6. Trip detail — initial state
- **Action:** Observe.
- **Expect:**
  - Journal card top-left shows trip name AND dates (no "set dates to begin"
    prompt — they were just set).
  - Map fills the rest of the viewport.
  - Map tools button (collapsed) top-right.
  - Compass bottom-right of the map, not overlapping any control at any sheet
    detent.
  - Bottom sheet with Plan / Bookings / Budget tabs, Plan active.
  - Onboarding card reflects what's actually missing — no stale "Name & dates"
    step since those exist.

### 7. Pin first destination (onboarding)
- **Action:** Tap "Pin first destination".
- **Expect:** Map enters pin-drop mode (cursor change or visible affordance).
  Tap on the map drops a pin at that location.

### 8. Add a day (onboarding)
- **Action:** Tap "Add day & items".
- **Expect:** Plan tab surfaces a Day 1 affordance (e.g. an "Add Day 1" button
  or auto-created Day 1 row). User can add itinerary items.

### 9. Tab switching
- **Action:** Tap Bookings, then Budget, then back to Plan.
- **Expect:** Map does NOT unmount. No `WebGL context was lost` in console.
  Map view stays put (no recenter, no refresh).

### 10. Currency
- **Action:** Open Bookings or Budget.
- **Expect:** Currency reflects user's chosen base currency (settable somewhere),
  not hardcoded USD.

### 11. Sheet drag
- **Action:** Drag the sheet header up and down.
- **Expect:** Free-drag — sheet parks wherever the user releases. No forced
  snap detents. At full height, compass and map controls do not overlap.

### 12. Map tools panel
- **Action:** Tap the map tools button (top-right).
- **Expect:** Panel expands with clear spacing between sections (POI search,
  layer visibility, zoom). No premature status banners. No popups blocking
  buttons.

### 13. POI search
- **Action:** Pick a category (e.g. Food), tap Search.
- **Expect:** Pins appear on the Singapore map. If empty, status message is
  inline (not a blocking popup). Any popup that does appear has an X close
  button and dismisses on tap-outside.

### 14. Granularity toggle
- **Action:** In Plan tab, switch granularity from Day → Hour → Trip.
- **Expect:** Plan view re-renders to reflect the chosen granularity. All three
  modes are functional.

## Pass criteria
- All 14 steps complete without console errors.
- No WebGL context loss on tab switching.
- No blocking popups without dismiss paths.
- No stale onboarding steps (state reflects reality).
- User can plan a 1-day Singapore trip end-to-end: create → pin → add day → add
  items → see budget → see map.

## Reference
- Initial walkthrough: 2026-04-13 session, surfaced 22-item polish list. See
  matching brainstorm doc in this directory for fix strategy.
