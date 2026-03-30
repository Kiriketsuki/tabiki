# Feature: Core SQLite Schema

## Overview

**User Story**: As a trip planner, I want my trip data persisted in a local SQLite database so that the app can query, filter, and aggregate trip information without re-parsing .trkip files.

**Problem**: The app currently has no persistent storage layer. The .trkip format library (F1.1) can parse files, but there is nowhere to store the parsed data for fast queries, budget aggregation, or tag-based discovery.

**Out of Scope**:

- Import/export between .trkip files and the database (F1.3/F1.4)
- Cross-file validation (F1.7)
- Obsidian compatibility metadata (F1.5)
- UI components or views — this is the data layer only

---

## Success Condition

> This feature is complete when all 5 tables are created via migration, each has a concrete repository with typed CRUD + relationship methods, and roundtrip tests confirm domain objects survive create/read/update/delete cycles with extra_fields preserved.

---

## Open Questions

| #   | Question          | Raised By | Resolved |
| :-- | :---------------- | :-------- | :------- |
| 1   | None at this time | —         | [x]      |

---

## Scope

### Must-Have

- Single migration (v1) creates all 5 tables (`trips`, `destinations`, `days`, `items`, `trip_tags`) with indexes: migration is idempotent via `IF NOT EXISTS`
- `TripRepository` with `findAll`, `findById`, `create`, `update`, `delete`, `findWithDestinations`, `findWithEverything`, `findByTag`, `findByDestinationCountry`
- `DestinationRepository` with `findByTripId`, `replaceForTrip`
- `DayRepository` with `findByTripId`, `findWithItems`
- `ItemRepository` with `findByDayId`, `reorder`, `moveToDay`; flattens/unflattens `location` and `cost` as prefixed columns
- `TripTagRepository` (standalone) with `findByTripId`, `replaceForTrip`, `findTripsByTag`
- `extra_fields` (JSON TEXT, max 4KB) on trips, destinations, days, items — validated in repository, rejects on overflow with `ExtraFieldsError`
- `PersistedTrip`, `PersistedDestination`, `PersistedDay`, `PersistedItem`, `FullTrip` domain types extending F1.1 format types
- `ON DELETE CASCADE` on all foreign keys — deleting a trip cleans up the full graph
- All repositories return new objects (immutable pattern) and use parameterized queries only

### Should-Have

- `sort_order` management on destinations and items for stable ordering

### Nice-to-Have

- `findWithEverything` uses a single multi-JOIN query rather than N+1 sequential queries

---

## Technical Plan

**Affected Components**:

- `src/shared/db/migrations/index.ts` — register migration v1
- `src/shared/db/migrations/001-core-schema.ts` — new migration file
- `src/domains/trip/repositories/TripRepository.ts` — new
- `src/domains/trip/repositories/DestinationRepository.ts` — new
- `src/domains/trip/repositories/DayRepository.ts` — new
- `src/domains/itinerary/repositories/ItemRepository.ts` — new
- `src/domains/trip/repositories/TripTagRepository.ts` — new
- `src/domains/trip/models/persisted.ts` — PersistedTrip, PersistedDestination, PersistedDay, FullTrip types
- `src/domains/itinerary/models/persisted.ts` — PersistedItem type
- `src/shared/db/errors.ts` — ExtraFieldsError

**Data Model Changes**:

- 5 new tables: `trips` (PK: slug text), `destinations` (PK: nanoid), `days` (PK: nanoid), `items` (PK: nanoid, location/cost flattened as prefixed columns), `trip_tags` (composite PK: trip_id + tag)
- 6 indexes: `destinations(trip_id)`, `destinations(country)`, `days(trip_id, day_number)`, `items(day_id)`, `items(cost_currency)`, `trip_tags(tag)`

**API Contracts**: N/A — data layer only, no HTTP endpoints.

**Dependencies**:

- `BaseRepository<T>` from `src/shared/db/BaseRepository.ts` (F0.3)
- `MigrationRunner` from `src/shared/db/MigrationRunner.ts` (F0.3)
- `ISqliteAdapter` from `src/shared/db/SqliteAdapter.ts` (F0.3)
- F1.1 format types: `Trip`, `Day`, `Item`, `Destination`, `Location`, `Cost`

**Risks**:
| Risk | Likelihood | Mitigation |
|:-----|:-----------|:-----------|
| MigrationRunner ledger gap (up() commits but record fails) | Low | All DDL uses `IF NOT EXISTS` for idempotent re-application |
| `extra_fields` bloat from malformed imports | Medium | 4KB cap enforced at repository layer; reject with clear error |
| Flattened location/cost columns become unwieldy if fields grow | Low | 1:1 relationship; if more fields needed later, migrate to separate table |

---

## Acceptance Scenarios

```gherkin
Feature: Core SQLite Schema
  As a trip planner
  I want trip data persisted in SQLite
  So that the app can query and aggregate trip information

  Background:
    Given a clean SQLite database with migration v1 applied

  Rule: Migration creates all tables and indexes

    Scenario: First migration run creates schema
      When the migration runner applies migration v1
      Then tables "trips", "destinations", "days", "items", "trip_tags" exist
      And all 6 indexes exist

    Scenario: Migration is idempotent
      Given migration v1 has already been applied
      When the migration runner attempts to apply migration v1 again
      Then no error is thrown
      And the schema is unchanged

  Rule: Trip CRUD with cascade delete

    Scenario: Create and retrieve a trip
      When I create a trip with slug "tokyo-2026"
      Then findById("tokyo-2026") returns the trip with matching fields

    Scenario: Delete trip cascades to children
      Given a trip "tokyo-2026" with 2 destinations, 3 days, 5 items, and 2 tags
      When I delete the trip "tokyo-2026"
      Then findById("tokyo-2026") returns null
      And no destinations, days, items, or tags reference "tokyo-2026"

  Rule: Relationship queries

    Scenario: findWithEverything returns full trip graph
      Given a trip "tokyo-2026" with destinations, days, items, and tags
      When I call findWithEverything("tokyo-2026")
      Then the result contains the trip, all destinations, all days, all items, and all tags

    Scenario: findByTag returns matching trips
      Given trip "tokyo-2026" has tag "asia"
      And trip "paris-2026" has tag "europe"
      When I call findByTag("asia")
      Then the result contains only "tokyo-2026"

    Scenario: findByDestinationCountry returns matching trips
      Given trip "tokyo-2026" has a destination with country "Japan"
      When I call findByDestinationCountry("Japan")
      Then the result contains "tokyo-2026"

  Rule: Item location and cost flattening

    Scenario: Item with location and cost roundtrips through DB
      Given an item with location {name: "Tsukiji", lat: 35.6654, lng: 139.7707} and cost {amount: 1500, currency: "JPY"}
      When I create and then retrieve the item
      Then the retrieved item has location.name "Tsukiji" and cost.amount 1500

    Scenario: Item without location or cost stores nulls
      Given an item with no location and no cost
      When I create and then retrieve the item
      Then the retrieved item has location undefined and cost undefined

  Rule: Extra fields validation

    Scenario: Extra fields within 4KB are preserved
      Given a trip with extra_fields {"custom_field": "value"}
      When I create and retrieve the trip
      Then extra_fields contains {"custom_field": "value"}

    Scenario: Extra fields exceeding 4KB are rejected
      Given a trip with extra_fields totaling 5000 bytes
      When I attempt to create the trip
      Then an ExtraFieldsError is thrown with the entity type and size

  Rule: Item ordering

    Scenario: Reorder items within a day
      Given day "d1" has items ["i1", "i2", "i3"] in sort order
      When I call reorder("d1", ["i3", "i1", "i2"])
      Then findByDayId("d1") returns items in order ["i3", "i1", "i2"]

    Scenario: Move item to different day
      Given item "i1" belongs to day "d1"
      When I call moveToDay("i1", "d2")
      Then item "i1" has day_id "d2"

  Rule: Tag management

    Scenario: Replace tags for a trip
      Given trip "tokyo-2026" has tags ["asia", "food"]
      When I call replaceForTrip("tokyo-2026", ["asia", "culture"])
      Then findByTripId("tokyo-2026") returns ["asia", "culture"]
```

---

## Task Breakdown

| ID   | Task                                                                                                                            | Priority | Dependencies | Status  |
| :--- | :------------------------------------------------------------------------------------------------------------------------------ | :------- | :----------- | :------ |
| T1   | Define persisted domain types (PersistedTrip, PersistedDestination, PersistedDay, PersistedItem, FullTrip) and ExtraFieldsError | High     | None         | pending |
| T2   | Write migration v1: CREATE TABLE (5 tables) + CREATE INDEX (6 indexes) with IF NOT EXISTS                                       | High     | None         | pending |
| T2.1 | Register migration in migrations/index.ts                                                                                       | High     | T2           | pending |
| T3   | Implement TripRepository (CRUD + findWithDestinations, findWithEverything, findByTag, findByDestinationCountry)                 | High     | T1, T2       | pending |
| T4   | Implement DestinationRepository (findByTripId, replaceForTrip)                                                                  | High     | T1, T2       | pending |
| T5   | Implement DayRepository (findByTripId, findWithItems)                                                                           | High     | T1, T2       | pending |
| T6   | Implement ItemRepository (findByDayId, reorder, moveToDay, location/cost flattening)                                            | High     | T1, T2       | pending |
| T7   | Implement TripTagRepository (findByTripId, replaceForTrip, findTripsByTag)                                                      | High     | T2           | pending |
| T8   | Write unit tests for all repositories and migration                                                                             | High     | T3-T7        | pending |

---

## Exit Criteria

- [ ] All Must-Have scenarios pass in CI
- [ ] No regressions on existing F1.1 or Epic 0 tests
- [ ] Migration is idempotent (can be re-run without error)
- [ ] Extra fields validated at 4KB cap with ExtraFieldsError
- [ ] All repositories use parameterized queries (no SQL interpolation of user data)
- [ ] Cascade delete verified: removing a trip leaves no orphaned rows

---

## References

- Design spec: `docs/superpowers/specs/2026-03-25-f1-2-core-sqlite-schema-design.md`
- GitHub issue: #98 — [Feature] F1.2: Core SQLite Schema
- Parent epic: #2 — Epic 1: Trip Data Model & Structured Language
- F1.1 format types: `src/lib/trkip-format/types/`
- Base classes: `src/shared/db/BaseRepository.ts`, `src/shared/db/MigrationRunner.ts`

---

_Authored by: Clault KiperS 4.6_
