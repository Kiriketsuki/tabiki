# Feature: Live Trip Mode

## Overview

**User Story**: As a traveller on an active trip, I want a dedicated live dashboard showing my current position on a map, my next scheduled item with a countdown, and quick actions to adjust plans on the fly, so that I can navigate my itinerary in real time without switching between multiple apps.

**Problem**: Once a trip transitions from planning to execution, the planner becomes a static reference document. There is no "active mode" that surfaces what matters right now -- the next stop, how far away it is, quick adjustments for delays. Travellers currently alt-tab between their itinerary, maps, and photo apps.

**Out of Scope**:

- Group/companion location sharing (Epic 8: Sharing & Community)
- Cloud sync queue processing (Epic 7: Cloud Sync -- F7.6 drains the outbox this epic creates)
- Live expense tracking UI (F5.6 -- architecturally adjacent, built as companion feature in the budget domain)
- Background location tracking (foreground-only GPS)
- Full itinerary editing in live mode (deep edits require planning mode toggle)

---

## Success Condition

> This feature is complete when a user can activate a trip, see a map-led live dashboard with their position and next item, adjust item times or skip items via a bottom sheet, capture and attach photos to items, and all mutations are recorded in an offline outbox for future sync.

---

## Open Questions

| #   | Question                                                                                    | Raised By  | Resolved                                           |
| :-- | :------------------------------------------------------------------------------------------ | :--------- | :------------------------------------------------- |
| 1   | Should haversine distance show walking time only, or offer walk/drive/transit estimates?    | Brainstorm | [x] Walking only (no routing API call)             |
| 2   | What is the max photo size before compression?                                              | Spec       | [x] 10 MB cap, compress/resize to ~1 MB target     |
| 3   | Should the outbox table store the full mutation payload or a reference to the affected row? | Spec       | [x] Full mutation payload (simpler replay in F7.6) |

---

## Scope

### Must-Have

- **F6.1 Trip status transitions**: `activateTrip()` and `completeTrip()` in TripService, auto-activate/complete prompts based on trip dates, manual override. Acceptance: trip status persists to SQLite and the live route becomes accessible only when status is `active`.
- **F6.2 Map-led live dashboard**: `/trips/:slug/live` route with MapCanvas (top ~45%), spotlight strip (next item + countdown + 3 quick actions), horizontal day chip bar. Acceptance: dashboard renders with live data for today's items, countdown updates every minute.
- **F6.3 On-the-fly adjustments**: Bottom sheet with skip, delay (30m/1h/custom time picker), and "add stop after" actions. Acceptance: item time_start updates in SQLite and the dashboard reflects the change immediately.
- **F6.4 Photo capture**: Camera-first via Capacitor `@capacitor/camera`, file picker fallback on web. 10 MB hard cap, compress/resize to ~1 MB target before storage. Photos stored in OPFS (same as booking attachments), linked to item_id with auto-tags (trip_id, lat/lng, captured_at). Acceptance: photo appears attached to the item after capture.
- **F6.5 Location awareness**: LocationService wrapping Capacitor/Web Geolocation. One-tap position + session-active foreground tracking. Consent sheet on first use with Epic 8 sharing hook. Acceptance: green dot appears on map at user's position, distance badge shows haversine distance to next item.
- **F6.6 Offline outbox**: `offline_outbox` SQLite table, every live-mode write records to outbox in same transaction. Silent in this epic (no UI indicator). Acceptance: mutations appear in outbox table, app works fully offline.

### Should-Have

- **Planning mode toggle**: `Plan ↕` button navigates to TripDetailView with sticky "Back to Live" banner. Acceptance: user can flip between live and planning views without data loss.
- **Location consent sheet with Epic 8 hook**: "Share with companions?" CTA shown but disabled ("coming soon"). Acceptance: consent flow grants location permission, sharing CTA is non-functional but visible.

### Nice-to-Have

- **Auto-advance spotlight**: when current time passes an item's time_end, spotlight automatically advances to the next item without user interaction.
- **Haptic feedback on countdown reaching zero**: device vibrates when it's time to leave for the next item.

---

## Technical Plan

**Affected Components**:

| Area             | Files                                                                   | Change                                        |
| :--------------- | :---------------------------------------------------------------------- | :-------------------------------------------- |
| New domain       | `src/domains/live/` (views, stores, services, repositories, components) | Create                                        |
| Trip services    | `src/domains/trip/services/TripService.ts`                              | Create (new file)                             |
| Router           | `src/app/router.ts`                                                     | Add `/trips/:slug/live` route                 |
| Migrations       | `src/shared/db/migrations/006-live-trip-tables.ts`                      | Create                                        |
| Migration index  | `src/shared/db/migrations/index.ts`                                     | Register migration 006                        |
| Map domain       | `src/domains/map/components/MapCanvas.vue`                              | Reuse (no modification)                       |
| Itinerary domain | `src/domains/itinerary/components/ItemRow.vue`                          | Reuse (no modification)                       |
| Trip models      | `src/domains/trip/models/persisted.ts`                                  | May add `activated_at` field to PersistedTrip |

**Data Model Changes**:

New table `offline_outbox`:

```sql
CREATE TABLE offline_outbox (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  operation TEXT NOT NULL,    -- 'update_item' | 'skip_item' | 'add_item' | 'attach_photo' | etc.
  payload TEXT NOT NULL,      -- JSON blob of the mutation
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  synced_at TEXT              -- NULL until F7.6 drains it
);
```

New table `item_photos`:

```sql
CREATE TABLE item_photos (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  thumbnail_path TEXT,
  size_bytes INTEGER NOT NULL,
  lat REAL,
  lng REAL,
  captured_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

Optional column addition to `trips`:

```sql
ALTER TABLE trips ADD COLUMN activated_at TEXT;
```

**Dependencies**:

- `@capacitor/camera` (Capacitor plugin for native camera -- dev dependency until Phase 2 Capacitor wrap)
- `@capacitor/geolocation` (Capacitor plugin for GPS -- same phasing)
- Existing: MapCanvas.vue, AttachmentService (OPFS pattern), BaseRepository

**Risks**:

| Risk                                             | Likelihood             | Mitigation                                                                   |
| :----------------------------------------------- | :--------------------- | :--------------------------------------------------------------------------- |
| Capacitor plugins unavailable in pure PWA mode   | High (Phase 1 is PWA)  | Web Geolocation API + file input fallbacks already designed                  |
| OPFS storage limits on mobile browsers           | Medium                 | Same pattern as booking attachments; 10 MB cap with ~1 MB compression target |
| setInterval countdown drift on backgrounded tabs | Low                    | Use `requestAnimationFrame` or `visibilitychange` listener to resync         |
| Outbox table grows unbounded without sync        | Low (Epic 7 drains it) | Add created_at index; optionally cap at N entries with FIFO eviction         |

---

## Acceptance Scenarios

```gherkin
Feature: Live Trip Mode
  As a traveller on an active trip
  I want a map-led live dashboard with real-time adjustments
  So that I can navigate my itinerary without switching apps

  Background:
    Given a trip "Seoul 2026" with status "planning"
    And the trip has start_date "2026-05-01" and end_date "2026-05-07"
    And today is "2026-05-01"
    And Day 1 has the following items:
      | name              | time_start | type     |
      | Hotel breakfast    | 08:00      | meal     |
      | Gyeongbokgung     | 10:00      | activity |
      | Insadong lunch     | 13:00      | meal     |
      | Bukchon Hanok      | 16:00      | activity |

  Rule: Trip status transitions control live mode access

    Scenario: Auto-activate prompt appears on trip start date
      When the user opens the trip
      Then a banner "Your trip starts today -- go live?" is shown
      When the user taps "Go live"
      Then the trip status changes to "active"
      And the user is navigated to "/trips/seoul-2026/live"

    Scenario: Manual activation from trip settings
      When the user opens trip settings
      And taps "Activate trip"
      Then the trip status changes to "active"

    Scenario: Live route is inaccessible for planning trips
      Given the trip status is "planning"
      When the user navigates to "/trips/seoul-2026/live"
      Then they are redirected to "/trips/seoul-2026"

    Scenario: Auto-complete prompt after trip end date
      Given the trip status is "active"
      And today is "2026-05-08"
      When the user opens the trip
      Then a banner "Your trip has ended -- mark as complete?" is shown

  Rule: Map-led dashboard shows position and next item

    Scenario: Dashboard renders with map and spotlight
      Given the trip is active
      And the current time is 09:28
      When the user opens the live dashboard
      Then the map occupies the top section
      And the spotlight strip shows "Gyeongbokgung" as next item
      And the countdown shows "32 min"
      And the day chip bar shows 4 items with "Hotel breakfast" greyed out

    Scenario: Countdown updates as time passes
      Given the live dashboard is open
      And the spotlight shows "32 min" to Gyeongbokgung
      When 1 minute passes
      Then the countdown shows "31 min"

  Rule: On-the-fly adjustments via bottom sheet

    Scenario: Skip an item
      When the user taps the "Gyeongbokgung" chip
      And selects "Skip this item"
      Then Gyeongbokgung is marked as skipped in the day chip bar
      And the spotlight advances to "Insadong lunch"

    Scenario: Delay an item by 30 minutes
      When the user taps "Adjust" on the spotlight card
      And selects "Delay" then "30 min"
      Then Gyeongbokgung time_start updates to "10:30"
      And the countdown recalculates

    Scenario: Add an unplanned stop
      When the user taps "Adjust" on the spotlight card
      And selects "Add stop after"
      And enters name "Coffee at Samcheong-dong" with time "09:45"
      Then a new item appears in the day chip bar between breakfast and Gyeongbokgung

  Rule: Photo capture attaches to items

    Scenario: Capture a photo from the spotlight card
      When the user taps "Photo" on the spotlight card
      Then the camera opens (or file picker on web)
      When the user takes a photo
      Then the photo is stored in OPFS
      And an item_photos record is created linked to Gyeongbokgung
      And the photo is auto-tagged with the current location and timestamp

    Scenario: Photo capture works offline
      Given the device has no network connection
      When the user captures a photo
      Then the photo is stored locally
      And an outbox entry is created for the photo attachment

  Rule: Location awareness shows position on map

    Scenario: One-tap position
      Given the user has granted location permission
      When the user taps the location button on the map
      Then a green dot appears at their current GPS position
      And a distance badge shows "~1.4 km -- ~18 min walk" to next item

    Scenario: Session-active tracking
      Given location is in session mode
      When the user's position changes
      Then the green dot moves on the map
      And the distance badge updates

    Scenario: Location consent on first use
      Given the user has not granted location permission
      When the user taps the location button
      Then a consent sheet explains what will be tracked
      And shows a disabled "Share with companions?" option
      When the user grants permission
      Then one-tap position activates

  Rule: Offline outbox records all mutations

    Scenario: Item adjustment recorded in outbox
      When the user delays Gyeongbokgung by 30 minutes
      Then an outbox entry is created with operation "update_item"
      And the payload contains the updated time_start

    Scenario: Outbox persists through app restart
      Given the outbox has 3 pending entries
      When the app is closed and reopened
      Then the outbox still has 3 pending entries

  Rule: Planning mode toggle

    Scenario: Switch to planning mode
      When the user taps "Plan" in the nav bar
      Then the TripDetailView is shown
      And a sticky "Back to Live" banner appears at the top
      When the user taps "Back to Live"
      Then they return to the live dashboard
```

---

## Task Breakdown

| ID   | Task                                                                                          | Priority | Dependencies | Status  |
| :--- | :-------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Create `src/domains/live/` domain scaffold (directories, .gitkeep files)                      | High     | None         | pending |
| T1.1 | Create migration 006: `offline_outbox` + `item_photos` tables + `trips.activated_at` column   | High     | None         | pending |
| T1.2 | Register migration 006 in `src/shared/db/migrations/index.ts`                                 | High     | T1.1         | pending |
| T2   | Create `TripService` with `activateTrip()` / `completeTrip()` in `src/domains/trip/services/` | High     | T1.1         | pending |
| T2.1 | Add auto-activate/complete prompt logic (banner component + date comparison)                  | High     | T2           | pending |
| T3   | Create `LiveTripStore` (Pinia) -- mode toggle, location state, current item tracking          | High     | T1           | pending |
| T4   | Create `LocationService` wrapping Capacitor/Web Geolocation API                               | High     | None         | pending |
| T4.1 | Create `LocationConsentSheet.vue` with permission flow + Epic 8 sharing hook                  | Med      | T4           | pending |
| T5   | Create `LiveDashboardView.vue` with map-led layout (route registration)                       | High     | T3, T4       | pending |
| T5.1 | Create spotlight strip component (next item, countdown, quick actions)                        | High     | T5           | pending |
| T5.2 | Create day chip bar component (horizontal scroll, done/active/future states)                  | High     | T5           | pending |
| T5.3 | Wire map panel (reuse MapCanvas.vue, add position dot + destination pin + route line)         | High     | T5, T4       | pending |
| T6   | Create adjustment bottom sheet (skip, delay, add stop)                                        | High     | T5.1, T5.2   | pending |
| T6.1 | Implement time nudge picker (30m / 1h / custom HH:MM)                                         | Med      | T6           | pending |
| T7   | Create `PhotoCaptureService` wrapping Capacitor Camera + web fallback                         | High     | None         | pending |
| T7.1 | Create `ItemPhotoRepository` for `item_photos` table                                          | High     | T1.1, T7     | pending |
| T7.2 | Create `PhotoCapture.vue` component + integration with spotlight/chip actions                 | Med      | T7, T7.1     | pending |
| T8   | Create `OfflineOutboxRepository` + transaction integration                                    | High     | T1.1         | pending |
| T8.1 | Wire outbox writes into all live-mode mutations (adjust, skip, add stop, photo)               | High     | T8, T6, T7   | pending |
| T9   | Create planning mode toggle (Plan button + "Back to Live" banner in TripDetailView)           | Med      | T5           | pending |
| T10  | Add route guard: redirect `/trips/:slug/live` to trip detail when status !== 'active'         | Med      | T2, T5       | pending |
| T11  | Write unit tests for TripService, LocationService, OfflineOutboxRepository                    | High     | T2, T4, T8   | pending |
| T12  | Write component tests for LiveDashboardView, spotlight, chip bar, adjustment sheet            | High     | T5, T6       | pending |
| T13  | Write Playwright E2E for full live mode flow (activate → dashboard → adjust → photo)          | Med      | All above    | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on itinerary, map, booking, or budget features
- [ ] Live dashboard renders correctly with map, spotlight, and chip bar
- [ ] Photo capture works via file picker on web (Capacitor camera tested when available)
- [ ] Location consent flow grants permission and shows position on map
- [ ] Offline outbox records all mutations (verified by inspecting SQLite directly)
- [ ] Planning mode toggle round-trips without data loss
- [ ] Route guard prevents live access for non-active trips

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (Epic 6: Live Trip Mode, F6.1--F6.6)
- Epic issue: #7
- Epic PR: #16
- Branch: `epic/7-epic-live-trip-mode`
- Booking attachment pattern (reuse target): `src/domains/booking/services/AttachmentService.ts`
- Trip status type: `src/lib/trkip-format/types/trip.ts` (`TripStatus = 'planning' | 'active' | 'completed'`)

---

_Authored by: Clault KiperS 4.6_
