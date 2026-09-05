# Feature: F2.6 Trip Overview Navigation — Timeline Strip

## Overview

**User Story**: As a trip planner, I want a visual timeline strip showing my entire itinerary so that I can quickly spot scheduling gaps, overlaps, and navigate between days without scrolling through individual cards.

**Problem**: The current Cards and List views show items day-by-day but provide no at-a-glance view of the full trip timeline. Users cannot see scheduling conflicts (overlapping items) or large gaps (wasted time) without mentally reconstructing the timeline from individual day cards. There is also no way to "walk through" a trip preview to see how the itinerary flows.

**Out of Scope**:

- Drag-to-reschedule items on the timeline (future enhancement)
- Travel time estimates in route connectors (depends on F3.3 / OpenRouteService)
- Live trip tracking (Epic 6 — but playhead infrastructure is shared)
- Per-item-type color coding (the waveform uses a unified trip gradient)

---

## Success Condition

> This feature is complete when a user viewing a trip detail can see, interact with, and play through a bottom-docked waveform timeline that accurately represents all itinerary items, highlights overlaps and gaps, and opens the item modal on tap.

---

## Open Questions

| #   | Question                                                           | Raised By  | Resolved                                                            |
| :-- | :----------------------------------------------------------------- | :--------- | :------------------------------------------------------------------ |
| 1   | Should the zoom scrubber be a continuous slider or discrete steps? | Brainstorm | Scrubber-style (video editing), discrete rendered levels internally |
| 2   | Exact auto-hide timeout — 5s confirmed or configurable?            | Design     | 5s default, not user-configurable in v1                             |

---

## Scope

### Must-Have

- **Waveform rendering**: SVG bezier path where height represents activity density. Trip gradient fill (indigo to pink) with vertical opacity mask. Each day has 15-20 control points for a dynamic, clustered look. — _Acceptance: waveform renders for any trip with 1+ items, shape matches item density per time window._
- **Overlap detection and display**: Diagonal striped red texture (hatched pattern) fills the area under the curve where items share time. Red stroke on top edge. — _Acceptance: any two items with overlapping time_start/time_end ranges produce a visible striped zone._
- **Gap detection and display**: Waveform drops to baseline and is absent where no items are scheduled. — _Acceptance: a gap of 2+ hours between consecutive items within a day results in the waveform returning to baseline._
- **Dashed tick marks**: White dashed vertical lines at each item's time position, extending from baseline to waveform height. — _Acceptance: one tick per item, positioned proportionally to time_start._
- **Tap to open modal**: Tapping near a tick mark opens the existing ItemModal in view mode for the nearest item. — _Acceptance: tap within a reasonable hit zone opens the correct item's modal._
- **Hover tooltip**: Hovering near a tick shows tooltip with item name and time range. — _Acceptance: tooltip appears within 150ms of hover, disappears on mouse leave._
- **Playhead and playback**: Vertical white line (no dot) that advances through the timeline on play. Play/pause, skip-back/forward, speed toggle (1x/1.5x/2x/0.5x). Time readout shows current day, time, and nearest item name. — _Acceptance: playhead moves smoothly, auto-scrolls the main itinerary view to follow._
- **Auto-hide behavior**: Strip shows on page load, hides after 5s of inactivity OR on fast scroll of main content. Reappears on hover near bottom edge or tap of trigger handle. Pin button locks it open. — _Acceptance: strip hides and reappears correctly, pin state persists during session._
- **Scrollable x-axis with drag**: Waveform and day labels scroll horizontally. Users can drag/swipe left-right to pan. Neighboring days are visible but faded at edges (70-80px fade gradients). — _Acceptance: dragging pans smoothly, edge fade is visible._
- **Zoom control**: Scrubber-style width control adjusting px-per-day. At least 4 levels from "all days visible" to "sub-day detail". Waveform re-renders at each zoom level. — _Acceptance: zoom in/out changes the visible time window, waveform recalculates control points._
- **Day labels and dividers**: Day labels scroll with waveform as x-axis. Subtle dashed vertical dividers between days. — _Acceptance: labels align with their day's waveform region at all zoom levels._
- **Playback controls row**: Fixed below day labels (does not scroll). Contains play/pause, skip, speed, readout, zoom scrubber, pin. — _Acceptance: controls remain visible and functional while scrolling the waveform._

### Should-Have

- **Keyboard shortcuts**: Space for play/pause, arrow keys for skip, +/- for zoom.
- **Smooth transitions**: Animated zoom level changes and auto-scroll during playback.
- **Touch gesture support**: Pinch-to-zoom on mobile for the timeline strip.

### Nice-to-Have

- **Mini-map indicator**: A thin bar above the waveform showing the visible window within the full trip.
- **Snap to day**: Double-tap a day label to center that day in the viewport.

---

## Technical Plan

**Affected Components**:

| Component                   | Path                                                           | Change                                                                        |
| :-------------------------- | :------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| TripDetailView              | `src/domains/itinerary/views/TripDetailView.vue`               | Mount TimelineStrip, wire item modal events                                   |
| TimelineStrip (new)         | `src/domains/itinerary/components/TimelineStrip.vue`           | Main container: dock, auto-hide, scroll, fade edges                           |
| TimelineWaveform (new)      | `src/domains/itinerary/components/TimelineWaveform.vue`        | SVG rendering: waveform path, ticks, overlaps, gaps, playhead                 |
| TimelinePlaybackBar (new)   | `src/domains/itinerary/components/TimelinePlaybackBar.vue`     | Fixed controls: play/pause, speed, readout, zoom, pin                         |
| TimelineTooltip (new)       | `src/domains/itinerary/components/TimelineTooltip.vue`         | Hover tooltip positioned near tick marks                                      |
| useTimelineVisibility (new) | `src/domains/itinerary/composables/use-timeline-visibility.ts` | Auto-hide logic: idle timer, fast-scroll detection, pin state, hover reveal   |
| useWaveformPath (new)       | `src/domains/itinerary/composables/use-waveform-path.ts`       | Bezier path generation from items/days, overlap zone detection, gap detection |
| useTimelineZoom (new)       | `src/domains/itinerary/composables/use-timeline-zoom.ts`       | Zoom level state, px-per-day calculation, scroll position management          |
| trip-viewport-store         | `src/domains/itinerary/stores/trip-viewport-store.ts`          | Already has playhead, zoom, playback — wire to UI                             |
| route-layer-store           | `src/domains/route/stores/route-layer-store.ts`                | Read-only — consume gaps/routes for overlap detection                         |
| trip-context-store          | `src/domains/trip/stores/trip-context-store.ts`                | Read-only — consume days, items, itemsByDayId                                 |

**Data Model Changes**: None. All data is derived from existing `PersistedItem` (time_start, time_end, duration, sort_order) and `PersistedDay` (date, day_number) models.

**API Contracts**: None — this is a purely client-side rendering feature.

**Dependencies**:

- `trip-viewport-store` (F2.1) — playhead, playback speed, window management
- `route-layer-store` (F2.5) — gap and route data for overlap detection
- `trip-context-store` — days, items, itemsByDayId

**Risks**:

| Risk                                                         | Likelihood | Mitigation                                                                                        |
| :----------------------------------------------------------- | :--------- | :------------------------------------------------------------------------------------------------ |
| SVG path generation perf on large trips (30+ days)           | Medium     | Debounce waveform recalculation; only compute visible window + 1 day buffer; memoize path strings |
| Auto-hide conflicts with mobile touch events                 | Medium     | Separate touch vs mouse event handlers; longer timeout on touch devices                           |
| Playhead sync drift during playback                          | Low        | Use requestAnimationFrame tied to viewport store's advancePlayhead; stop on blur                  |
| Overlap detection false positives (items without time_start) | Low        | Items without time_start are excluded from waveform; only timed items participate                 |

---

## Acceptance Scenarios

```gherkin
Feature: F2.6 Trip Overview Navigation — Timeline Strip
  As a trip planner
  I want a visual timeline strip at the bottom of the trip detail view
  So that I can see my full itinerary at a glance and navigate between items

  Background:
    Given a trip "Tokyo Adventure" with 5 days and 15 items exists
    And the user is on the trip detail view

  Rule: Waveform renders the trip timeline

    Scenario: Waveform shows activity density for each day
      Given Day 2 has 4 tightly packed items between 9:00 and 19:00
      And Day 3 has 2 items only in the morning
      When the timeline strip is visible
      Then the Day 2 waveform region should have higher peaks than Day 3
      And each item should have a dashed tick mark at its time position

    Scenario: Empty trip shows no waveform
      Given a trip with 0 items
      When the trip detail view loads
      Then the timeline strip should not render

  Rule: Overlaps are highlighted with striped texture

    Scenario: Two overlapping items produce a striped zone
      Given Day 2 has "Meiji Shrine" from 11:00-13:00
      And Day 2 has "Harajuku Walk" from 12:00-14:00
      When the timeline strip renders
      Then the overlap zone between 12:00-13:00 should show diagonal red stripes
      And the top edge of the overlap zone should have a red stroke

    Scenario: Non-overlapping items show no overlap markers
      Given Day 1 has "Senso-ji" from 9:00-11:00
      And Day 1 has "Akihabara" from 12:00-14:00
      When the timeline strip renders
      Then no overlap zone should be visible in the Day 1 region

  Rule: Gaps are represented by absent waveform

    Scenario: Large gap shows empty baseline
      Given Day 3 has "Hot Springs" ending at 13:00
      And Day 3 has no items until the next day
      When the timeline strip renders
      Then the waveform should drop to baseline after 13:00
      And no badge or label should appear in the gap

  Rule: Tap opens item modal

    Scenario: Tapping a tick mark opens the item modal
      Given the timeline strip is visible
      When the user taps near the tick mark for "Senso-ji Temple"
      Then the ItemModal should open in view mode for "Senso-ji Temple"

    Scenario: Tapping empty waveform area does nothing
      Given the timeline strip is visible
      When the user taps on the waveform far from any tick mark
      Then no modal should open

  Rule: Hover shows tooltip

    Scenario: Hovering near a tick shows item info
      Given the timeline strip is visible
      When the user hovers near the tick mark for "Shibuya Crossing"
      Then a tooltip should appear showing "Shibuya Crossing" and "4:00 PM - 5:30 PM"

  Rule: Playback advances the playhead

    Scenario: Playing advances the playhead through the trip
      Given the timeline strip is visible
      And the playhead is at the start of Day 1
      When the user presses play
      Then the playhead should advance rightward through the waveform
      And the time readout should update to show current day, time, and nearest item

    Scenario: Speed toggle changes playback rate
      Given playback is active at 1x speed
      When the user taps the speed toggle
      Then the speed should change to 1.5x
      And the playhead should advance faster

    Scenario: Playback auto-scrolls the main view
      Given playback is active and the playhead reaches Day 3
      When the playhead enters Day 3's time range
      Then the main itinerary view should scroll to show Day 3's items

  Rule: Auto-hide and pin behavior

    Scenario: Strip auto-hides after inactivity
      Given the timeline strip is visible and not pinned
      When no interaction occurs for 5 seconds
      Then the timeline strip should slide out of view

    Scenario: Fast scroll hides the strip
      Given the timeline strip is visible and not pinned
      When the user scrolls the main content rapidly
      Then the timeline strip should hide

    Scenario: Hover near bottom edge reveals the strip
      Given the timeline strip is hidden
      When the user hovers near the bottom edge of the viewport
      Then the timeline strip should slide into view

    Scenario: Pin keeps the strip visible
      Given the timeline strip is visible
      When the user taps the pin button
      Then the strip should remain visible regardless of inactivity or scroll

  Rule: Zoom adjusts the visible time window

    Scenario: Zooming in shows fewer days at higher detail
      Given the zoom level is at 2x (default)
      When the user increases zoom to 3x
      Then fewer days should be visible
      And the waveform should show more detail per day

    Scenario: Zooming out shows more days
      Given the zoom level is at 2x
      When the user decreases zoom to 1x
      Then all 5 days should be visible in the viewport

  Rule: Horizontal scrolling with drag

    Scenario: Dragging pans across the trip
      Given the zoom level shows approximately 2 days
      And the view is centered on Day 2
      When the user drags the waveform to the left
      Then Days 3 and 4 should scroll into view
      And the edges should show fade gradients
```

---

## Task Breakdown

| ID   | Task                                                                                                                                                   | Priority | Dependencies | Status  |
| :--- | :----------------------------------------------------------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Create `useWaveformPath` composable — bezier path generation from items/days, overlap zone detection, gap detection, control point density calculation | High     | None         | pending |
| T1.1 | Unit tests for waveform path generation — verify paths for empty trips, single-day, multi-day, overlap zones, gap zones                                | High     | T1           | pending |
| T2   | Create `useTimelineZoom` composable — zoom level state, px-per-day, scroll position management, scrubber-style control                                 | High     | None         | pending |
| T2.1 | Unit tests for zoom composable — level transitions, scroll position preservation on zoom change                                                        | High     | T2           | pending |
| T3   | Create `useTimelineVisibility` composable — idle timer, fast-scroll detection, pin state, hover-reveal, show/hide transitions                          | High     | None         | pending |
| T3.1 | Unit tests for visibility composable — timer-based hide, scroll-speed hide, pin override, hover reveal                                                 | High     | T3           | pending |
| T4   | Create `TimelineWaveform.vue` — SVG rendering: gradient defs, waveform fill+stroke, striped overlap pattern, dashed ticks, playhead line, day dividers | High     | T1, T2       | pending |
| T4.1 | Unit tests for TimelineWaveform — renders correct number of ticks, overlap zones present, playhead positioned correctly                                | High     | T4           | pending |
| T5   | Create `TimelineTooltip.vue` — positioned tooltip with item name and time range                                                                        | Med      | T4           | pending |
| T6   | Create `TimelinePlaybackBar.vue` — play/pause, skip, speed toggle, time readout, zoom scrubber, pin button                                             | High     | T2, T3       | pending |
| T6.1 | Unit tests for PlaybackBar — button states, speed cycling, zoom interaction, pin toggle                                                                | High     | T6           | pending |
| T7   | Create `TimelineStrip.vue` — container: dock positioning, scroll area, fade edges, wires sub-components together                                       | High     | T4, T5, T6   | pending |
| T7.1 | Wire playhead to `trip-viewport-store` — connect play/pause/speed/advancePlayhead to the existing store actions                                        | High     | T7           | pending |
| T7.2 | Wire item tap to ItemModal — nearest-item detection on tap, emit select-item event to TripDetailView                                                   | High     | T7           | pending |
| T8   | Mount TimelineStrip in `TripDetailView.vue` — add component, wire modal events, handle drag-to-pan                                                     | Med      | T7           | pending |
| T9   | Integration tests — full strip renders in trip detail, tap opens modal, playback advances, auto-hide works                                             | Med      | T8           | pending |
| T10  | Playwright E2E — timeline visible on trip load, tap item opens modal, pin toggle, zoom in/out                                                          | Low      | T9           | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on Cards view, List view, or ItemModal
- [ ] Timeline renders correctly for trips with 1-30 days
- [ ] Overlap detection matches route-layer-store gap data
- [ ] Playhead sync uses trip-viewport-store (no parallel state)
- [ ] Auto-hide does not interfere with FAB button positioning
- [ ] SVG render time < 16ms for trips up to 10 days (no jank)
- [ ] Touch drag/swipe works on mobile viewport

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (F2.6 row)
- Visual mockup: `.brainstorm/2204250-1775615303/content/timeline-waveform-v4.html`
- Viewport store: `src/domains/itinerary/stores/trip-viewport-store.ts`
- Route layer store: `src/domains/route/stores/route-layer-store.ts`
- GitHub Issue: #122
- GitHub PR: #126

---

_Authored by: Clault KiperS 4.6_
