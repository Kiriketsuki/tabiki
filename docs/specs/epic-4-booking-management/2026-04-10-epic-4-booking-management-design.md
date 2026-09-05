# Feature: Booking Management

## Overview

**User Story**: As a trip planner, I want to attach real-world bookings (flights, hotels, activities, restaurants) to my itinerary items so that all my confirmation details, documents, and reservation info live alongside my trip plan.

**Problem**: Trip planners currently have no way to store booking confirmations, reference numbers, or attached documents within the app. Booking details live in scattered emails, screenshots, and separate apps — leading to missed reservations and frantic searching at airports and hotel lobbies.

**Out of Scope**:

- Online booking or price comparison (this is a record-keeping tool, not a booking engine)
- OCR / automatic extraction from confirmation emails or photos (future Epic 5 territory via F5.6)
- Booking notifications or reminders (future Epic 6 Live Trip Mode territory)
- Cross-trip booking templates or reuse
- Sync of booking status with external providers

---

## Success Condition

> This feature is complete when a user can create, view, edit, and delete bookings of any supported type (flight, hotel, activity, restaurant, generic), link them to itinerary items, attach documents and photos, and have those bookings round-trip through `.trkip` export/import without data loss.

---

## Open Questions

| #   | Question                                                                                                               | Raised By | Resolved |
| :-- | :--------------------------------------------------------------------------------------------------------------------- | :-------- | :------- |
| 1   | Maximum attachment file size limit? (suggest 25MB per file)                                                            | Spec      | [ ]      |
| 2   | Should deleted bookings cascade-delete their filesystem attachments immediately, or soft-delete with periodic cleanup? | Spec      | [ ]      |

---

## Scope

### Must-Have

- **F4.1 Generic booking card**: Shared UI component rendering status badge (pending/confirmed/cancelled), date range, confirmation code, provider name, and booking type icon. Used as the display unit across all views. Acceptance: card renders correctly for all 5 booking types with appropriate status colors (yellow/green/red).
- **F4.2 Flight booking form + display**: Type-specific form capturing airline, flight number, departure/arrival terminals, departure/arrival times, seat, cabin class. Acceptance: user can create a flight booking, see all fields on the booking card, and edit any field.
- **F4.3 Hotel booking form + display**: Type-specific form capturing property name, check-in/out dates and times, room type, address, phone. Acceptance: user can create a hotel booking spanning multiple days and link it to multiple "stay" items.
- **F4.4 Activity booking form + display**: Type-specific form capturing venue, time slot, ticket count, special instructions. Acceptance: user can create an activity booking and link it to an itinerary item.
- **F4.5 Restaurant booking form + display**: Type-specific form capturing restaurant name, reservation time, party size, dietary notes. Acceptance: user can create a restaurant booking and link it to a "meal" item.
- **F4.6a Document attachment**: Attach PDFs, screenshots, and confirmation emails to any booking. Filesystem storage with DB path reference. Acceptance: user can attach a file, see it listed on the booking card, and open/preview it.
- **F4.6b Menu/price photo capture**: Camera-first capture flow for menus and price lists, stored as photo attachments with `kind: 'photo'`. Acceptance: user can take a photo or pick from gallery, see thumbnail on booking card.
- **Booking-item linking**: Many-to-many relationship via junction table. A booking can link to multiple items (hotel spanning days), an item can have multiple bookings (flight + lounge). Acceptance: user can link/unlink bookings from the item detail view and from the booking detail view.
- **Booking CRUD**: Create, read, update, delete with cascade (deleting a booking removes its links and attachments). Acceptance: all operations persist across app restart.
- **`.trkip` round-trip**: Bookings serialize to a trip-level `bookings:` array in `.trkip` format and deserialize without data loss. Acceptance: export then import produces identical booking data.

### Should-Have

- **Booking list view**: All bookings for a trip, filterable by type and status. Sortable by date.
- **Status transition validation**: Enforce valid transitions (pending -> confirmed, pending -> cancelled, confirmed -> cancelled). Block invalid transitions (cancelled -> pending).

### Nice-to-Have

- **Cross-trip booking search**: Search bookings across all trips by confirmation code or provider name.
- **Photo thumbnail generation**: Auto-generate smaller thumbnails for photo attachments to speed up list rendering.

---

## Technical Plan

**Affected Components**:

- `src/domains/booking/` — entire domain (models, repositories, services, components, views, stores)
- `src/shared/db/migrations/004-bookings-tables.ts` — new migration
- `src/shared/db/migrations/index.ts` — register migration
- `src/domains/trip-data/mappers/row-fns.ts` — add booking mapper functions
- `src/lib/trkip-format/types/` — extend with booking types for `.trkip` format
- `src/domains/trip/stores/trip-context-store.ts` — expose bookings in trip context
- `src/domains/itinerary/components/ItemRow.vue` — booking indicator on linked items
- Router config — add booking routes

**Data Model Changes**:

3 new tables in migration 004:

```sql
-- Core booking entity
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('flight','hotel','activity','restaurant','generic')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled')),
  name TEXT NOT NULL,
  confirmation_code TEXT,
  provider TEXT,
  date_start TEXT,
  date_end TEXT,
  cost_amount REAL,
  cost_currency TEXT,
  notes TEXT,
  extra_fields TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_bookings_trip_id ON bookings(trip_id);
CREATE INDEX IF NOT EXISTS idx_bookings_trip_type ON bookings(trip_id, type);
CREATE INDEX IF NOT EXISTS idx_bookings_trip_status ON bookings(trip_id, status);

-- Many-to-many junction: bookings <-> items
CREATE TABLE IF NOT EXISTS booking_item_links (
  booking_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  PRIMARY KEY (booking_id, item_id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_bil_item_id ON booking_item_links(item_id);

-- Filesystem-referenced attachments
CREATE TABLE IF NOT EXISTS booking_attachments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('document','photo')),
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  thumbnail_path TEXT,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ba_booking_id ON booking_attachments(booking_id);
```

**Type-specific detail interfaces** (serialized into `extra_fields` JSON):

| Type       | Interface           | Fields                                                                                                            |
| :--------- | :------------------ | :---------------------------------------------------------------------------------------------------------------- |
| flight     | `FlightDetails`     | airline, flight_number, departure_terminal?, arrival_terminal?, departure_time, arrival_time, seat?, cabin_class? |
| hotel      | `HotelDetails`      | property_name, check_in_time?, check_out_time?, room_type?, address?, phone?                                      |
| activity   | `ActivityDetails`   | venue, time_slot?, ticket_count?, special_instructions?                                                           |
| restaurant | `RestaurantDetails` | restaurant_name, reservation_time, party_size, dietary_notes?                                                     |
| generic    | `GenericDetails`    | custom_fields: Record<string, string>                                                                             |

**New Domain Files** (following established patterns):

```
src/domains/booking/
  models/
    persisted.ts          — PersistedBooking, PersistedBookingItemLink, PersistedBookingAttachment
    booking-types.ts      — BookingType, BookingStatus, FlightDetails, HotelDetails, etc.
  repositories/
    BookingRepository.ts  — extends BaseRepository<PersistedBooking>
    BookingItemLinkRepository.ts — junction table operations
    BookingAttachmentRepository.ts — extends BaseRepository<PersistedBookingAttachment>
  mappers/
    row-fns.ts            — bookingToRow, bookingFromRow, BOOKING_KNOWN_KEYS, etc.
  services/
    BookingService.ts     — orchestrates CRUD across booking + links + attachments
    AttachmentService.ts  — filesystem operations (save, delete, thumbnail)
  stores/
    booking-store.ts      — Pinia store for booking state
  components/
    BookingCard.vue       — F4.1 generic card
    BookingForm.vue       — type-aware form (switches fields by type)
    FlightFields.vue      — flight-specific form fields
    HotelFields.vue       — hotel-specific form fields
    ActivityFields.vue    — activity-specific form fields
    RestaurantFields.vue  — restaurant-specific form fields
    GenericFields.vue     — key-value pair editor
    AttachmentList.vue    — file/photo list with preview
    AttachmentUpload.vue  — file picker + camera capture (F4.6a/b)
    BookingLinkPicker.vue — item linking UI
  views/
    BookingListView.vue   — all bookings for a trip
    BookingDetailView.vue — single booking detail + edit
```

**Dependencies**:

- Capacitor Filesystem API (for attachment storage on mobile)
- Capacitor Camera API (for F4.6b photo capture)
- No external services required (offline-first)

**Risks**:

| Risk                                                     | Likelihood | Mitigation                                                                              |
| :------------------------------------------------------- | :--------- | :-------------------------------------------------------------------------------------- |
| Large attachments degrade app performance                | Medium     | Enforce file size limit, lazy-load attachment previews, thumbnail generation for photos |
| Filesystem path references break on app update/migration | Low        | Use relative paths from a well-known app data directory, validate paths on load         |
| Many-to-many linking UI complexity                       | Medium     | Start with simple link/unlink buttons, defer drag-and-drop to later epic                |
| `.trkip` format extension breaks existing parsers        | Low        | Bookings array is additive — existing parsers ignore unknown keys via index signatures  |

---

## Acceptance Scenarios

```gherkin
Feature: Booking Management
  As a trip planner
  I want to attach bookings to my itinerary
  So that all my confirmation details live alongside my trip plan

  Background:
    Given the app is loaded
    And the database contains a trip "Japan Spring 2026" with slug "japan-2026"
    And that trip has 3 days with items

  Rule: Users can create bookings of any supported type

    Scenario: Create a flight booking
      Given I am on the booking list for "Japan Spring 2026"
      When I tap "Add Booking" and select "Flight"
      And I fill in airline "ANA", flight number "NH203", departure time "10:30", arrival time "14:00"
      And I enter confirmation code "ABC123"
      And I tap "Save"
      Then I should see a booking card with type "Flight", status "pending", and confirmation "ABC123"
      And the booking persists after app restart

    Scenario: Create a hotel booking spanning multiple days
      Given I am on the booking list for "Japan Spring 2026"
      When I tap "Add Booking" and select "Hotel"
      And I fill in property name "Shinjuku Granbell", check-in date "2026-04-01", check-out date "2026-04-04"
      And I enter confirmation code "HT-99887"
      And I tap "Save"
      Then I should see a booking card with type "Hotel" and date range "Apr 1 - Apr 4"

    Scenario: Create a restaurant booking
      Given I am on the booking list for "Japan Spring 2026"
      When I tap "Add Booking" and select "Restaurant"
      And I fill in restaurant name "Ichiran Shibuya", reservation time "19:00", party size "2"
      And I tap "Save"
      Then I should see a booking card with type "Restaurant" and party size "2"

    Scenario: Create an activity booking
      Given I am on the booking list for "Japan Spring 2026"
      When I tap "Add Booking" and select "Activity"
      And I fill in venue "teamLab Borderless", time slot "15:00", ticket count "2"
      And I tap "Save"
      Then I should see a booking card with type "Activity" and ticket count "2"

    Scenario: Create a generic booking for an unsupported type
      Given I am on the booking list for "Japan Spring 2026"
      When I tap "Add Booking" and select "Other"
      And I fill in name "Pocket WiFi Rental"
      And I add custom field "Pickup" with value "Narita Airport Post Office"
      And I add custom field "Return" with value "Any post office"
      And I tap "Save"
      Then I should see a booking card with type "Other" and name "Pocket WiFi Rental"

  Rule: Bookings have a linear status lifecycle

    Scenario: Confirm a pending booking
      Given I have a pending flight booking "ANA NH203"
      When I open the booking detail and change status to "Confirmed"
      Then the booking card should show a green "Confirmed" badge

    Scenario: Cancel a confirmed booking
      Given I have a confirmed hotel booking "Shinjuku Granbell"
      When I open the booking detail and change status to "Cancelled"
      Then the booking card should show a red "Cancelled" badge

    Scenario: Cannot revert a cancelled booking to pending
      Given I have a cancelled booking "Old Reservation"
      When I open the booking detail
      Then the status selector should not offer "Pending" as an option

  Rule: Bookings link to itinerary items (many-to-many)

    Scenario: Link a booking to an itinerary item
      Given I have a flight booking "ANA NH203"
      And the trip has an item "Fly to Tokyo" of type "transport"
      When I open the booking detail and tap "Link Item"
      And I select "Fly to Tokyo"
      Then the booking shows "Fly to Tokyo" in its linked items
      And the item "Fly to Tokyo" shows a booking indicator

    Scenario: Link a hotel booking to multiple stay items
      Given I have a hotel booking "Shinjuku Granbell" spanning Apr 1-4
      And the trip has "stay" items on Day 1, Day 2, and Day 3
      When I link the booking to all three stay items
      Then the booking shows 3 linked items
      And each stay item shows a booking indicator

    Scenario: Unlink a booking from an item
      Given booking "ANA NH203" is linked to item "Fly to Tokyo"
      When I open the booking detail and remove the link to "Fly to Tokyo"
      Then the booking shows no linked items
      And "Fly to Tokyo" no longer shows a booking indicator

  Rule: Documents and photos can be attached to bookings

    Scenario: Attach a PDF confirmation to a booking
      Given I have a confirmed flight booking "ANA NH203"
      When I open the booking detail and tap "Attach Document"
      And I select a PDF file "ana-confirmation.pdf"
      Then the attachment list shows "ana-confirmation.pdf" with a document icon
      And the file is stored on the device filesystem

    Scenario: Capture a menu photo for a restaurant booking
      Given I have a restaurant booking "Ichiran Shibuya"
      When I open the booking detail and tap "Take Photo"
      And I capture a photo of the menu
      Then the attachment list shows a photo thumbnail
      And the attachment has kind "photo"

    Scenario: Delete an attachment
      Given booking "ANA NH203" has an attached PDF "ana-confirmation.pdf"
      When I open the attachment list and delete "ana-confirmation.pdf"
      Then the attachment no longer appears in the list
      And the file is removed from the filesystem

  Rule: Bookings survive .trkip export/import round-trip

    Scenario: Export and re-import preserves all booking data
      Given the trip has a confirmed flight booking "ANA NH203" with confirmation "ABC123"
      And the booking is linked to item "Fly to Tokyo"
      And the booking has an attached document
      When I export the trip as a .trkip file
      And I import the .trkip file into a new trip
      Then the imported trip contains a flight booking "ANA NH203" with status "confirmed"
      And the confirmation code is "ABC123"
      And the booking is linked to the corresponding item
      And the attachment metadata is preserved

  Rule: Bookings can be edited and deleted

    Scenario: Edit a booking's details
      Given I have a flight booking "ANA NH203"
      When I open the booking detail and change the flight number to "NH205"
      And I tap "Save"
      Then the booking card shows flight number "NH205"

    Scenario: Delete a booking cascades to links and attachments
      Given I have a booking "ANA NH203" linked to "Fly to Tokyo" with 1 attachment
      When I delete the booking
      Then the booking no longer appears in the booking list
      And "Fly to Tokyo" no longer shows a booking indicator
      And the attachment file is removed from the filesystem
```

---

## Task Breakdown

| ID   | Task                                                                                                              | Priority | Dependencies     | Status  |
| :--- | :---------------------------------------------------------------------------------------------------------------- | :------- | :--------------- | :------ |
| T1   | Define booking domain models (`persisted.ts`, `booking-types.ts`)                                                 | High     | None             | pending |
| T1.1 | Define type-specific detail interfaces (Flight, Hotel, Activity, Restaurant, Generic)                             | High     | T1               | pending |
| T2   | Create migration `004-bookings-tables.ts` (bookings, booking_item_links, booking_attachments)                     | High     | T1               | pending |
| T3   | Implement booking mapper functions (`row-fns.ts` with KNOWN_KEYS, extra_fields)                                   | High     | T1, T2           | pending |
| T4   | Implement `BookingRepository` extending BaseRepository                                                            | High     | T3               | pending |
| T4.1 | Implement `BookingItemLinkRepository` (link/unlink/findByBooking/findByItem)                                      | High     | T3               | pending |
| T4.2 | Implement `BookingAttachmentRepository`                                                                           | High     | T3               | pending |
| T5   | Implement `AttachmentService` (filesystem save/delete, path management)                                           | High     | T4.2             | pending |
| T6   | Implement `BookingService` (orchestrates CRUD across booking + links + attachments)                               | High     | T4, T4.1, T5     | pending |
| T7   | Implement `booking-store.ts` (Pinia store)                                                                        | High     | T6               | pending |
| T8   | Build `BookingCard.vue` (F4.1 — generic card with status badge, dates, confirmation)                              | High     | T1.1             | pending |
| T8.1 | Build type-specific field components (FlightFields, HotelFields, ActivityFields, RestaurantFields, GenericFields) | High     | T8               | pending |
| T9   | Build `BookingForm.vue` (type-aware create/edit form)                                                             | High     | T7, T8.1         | pending |
| T10  | Build `AttachmentList.vue` and `AttachmentUpload.vue` (F4.6a + F4.6b)                                             | High     | T5, T7           | pending |
| T11  | Build `BookingLinkPicker.vue` (item linking UI)                                                                   | High     | T7               | pending |
| T12  | Build `BookingListView.vue` and `BookingDetailView.vue`                                                           | High     | T8, T9, T10, T11 | pending |
| T13  | Add booking routes to router config                                                                               | Med      | T12              | pending |
| T14  | Add booking indicator to `ItemRow.vue` for linked items                                                           | Med      | T7               | pending |
| T15  | Extend `.trkip` format types and export/import for bookings                                                       | High     | T6               | pending |
| T16  | Integrate bookings into `trip-context-store.ts`                                                                   | Med      | T7               | pending |
| T17  | Status transition validation (enforce lifecycle rules)                                                            | Med      | T6               | pending |
| T18  | Booking list filtering by type and status                                                                         | Med      | T12              | pending |
| T19  | Unit tests for BookingRepository, BookingService, mappers                                                         | High     | T6               | pending |
| T20  | Integration tests for booking CRUD + attachment lifecycle                                                         | High     | T19              | pending |
| T21  | BDD step definitions for acceptance scenarios                                                                     | High     | T12              | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on itinerary or trip features
- [ ] Booking CRUD operations persist across app restart
- [ ] `.trkip` export/import round-trip preserves all booking data without loss
- [ ] Attachment files are correctly stored/deleted on filesystem
- [ ] Status badge colors render correctly (yellow=pending, green=confirmed, red=cancelled)
- [ ] Many-to-many linking works bidirectionally (booking->items and item->bookings)
- [ ] 80%+ test coverage on booking domain

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (Epic 4 section)
- GitHub issue: #5
- GitHub PR: #14
- Existing patterns: `src/domains/route/` (repository + mapper), `src/shared/db/BaseRepository.ts`
- `.trkip` format: `docs/trkip-format.md`, `docs/trkip-format-cheatsheet.md`

---

_Authored by: Clault KiperS 4.6_
