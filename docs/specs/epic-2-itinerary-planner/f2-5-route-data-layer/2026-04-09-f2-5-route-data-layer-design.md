# Feature: F2.5 Route Data Layer

## Overview

**User Story**: As a trip planner, I want computed routes between consecutive itinerary items so that the map (Epic 3) can render displacement vectors, transit paths, and travel estimates.

**Problem**: Items exist as isolated points with optional coordinates. There is no concept of the journey between them -- no distance, no travel time, no geometry. The map layer (Epic 3) needs this data to render meaningful paths, and the itinerary views could eventually surface travel estimates between activities.

**Out of Scope**:

- Map rendering / route visualization (Epic 3)
- UI for route connectors between items in list/card views (future feature)
- Multi-modal route alternatives (showing walk AND drive for the same leg)
- Manual route drawing / waypoint editing
- Turn-by-turn navigation

---

## Success Condition

> This feature is complete when the RouteLayerStore exposes a reactive collection of computed routes (with geometry, distance, duration, and transit mode) for all consecutive item pairs that have resolvable coordinates, and those routes are persisted in SQLite for offline access.

---

## Open Questions

| #   | Question                                                      | Raised By | Resolved |
| :-- | :------------------------------------------------------------ | :-------- | :------- |
| 1   | ORS API key management -- env var, user settings, or bundled? | spec      | [ ]      |
| 2   | Rate limiting strategy for ORS free tier (40 req/min)         | spec      | [ ]      |

---

## Scope

### Must-Have

- **Route model and persistence**: `routes` table in SQLite, `PersistedRoute` interface, `RouteRepository` extending `BaseRepository` -- acceptance: routes can be CRUD'd and survive app restart
- **Displacement vector computation**: Given two items with lat/lng, compute haversine distance and bearing -- acceptance: correct within 0.1% of reference for known coordinate pairs
- **ORS integration with offline fallback**: When online, fetch real route geometry from OpenRouteService; when offline or ORS fails, fall back to haversine straight-line vectors -- acceptance: routes are computed regardless of network state
- **Transit mode auto-classification**: Classify route mode based on distance heuristics (<2km walk, <50km drive, >500km flight, default drive) -- acceptance: heuristic produces correct mode for representative test cases
- **Transit mode user override**: Route model supports `mode_override` flag; when set, recomputation preserves the user's chosen mode -- acceptance: overridden mode survives item reorder and recomputation
- **Transit mode inference from transport items**: If a `transport`-type item sits between two activities, infer mode from that item's metadata -- acceptance: a "Shinkansen" transport item between two activities produces mode=transit
- **Debounced eager recomputation**: When items change (create, update, delete, reorder, move between days), mark affected routes stale and recompute after 2s settle -- acceptance: rapid edits don't trigger per-edit API calls; final state is correct
- **Geocoding for items with name but no coordinates**: Before marking a route gap as incomplete, attempt to geocode items that have `location.name` or `location.address` but no lat/lng; write resolved coordinates back to the item -- acceptance: item with address "Shibuya Crossing, Tokyo" gets lat/lng populated
- **Cross-day routes**: Compute a route from the last item of day N to the first item of day N+1, flagged with `cross_day: true` -- acceptance: cross-day routes appear in the store alongside within-day routes
- **Gap tracking**: The RouteLayerStore exposes a computed list of item pairs that could not be connected (both items lack resolvable coordinates) -- acceptance: gaps are queryable with reason codes
- **RouteLayerStore (Pinia)**: Reactive store that subscribes to TripContextStore changes, manages route state, and exposes routes/gaps to consumers -- acceptance: store updates reactively when items change

### Should-Have

- **Batch ORS requests**: Group multiple route queries into a single ORS matrix/directions request where possible to reduce API calls
- **Cache-aware recomputation**: Skip ORS call if both items' coordinates and mode haven't changed since last computation

### Nice-to-Have

- **Transport item name-to-mode mapping**: A configurable dictionary (e.g., "Shinkansen" -> transit, "Uber" -> drive, "walking tour" -> walk) for smarter inference

---

## Technical Plan

**Affected Components**:

| Path                                                   | Change                                                |
| :----------------------------------------------------- | :---------------------------------------------------- |
| `src/domains/route/` (new)                             | New domain: models, repository, services, store       |
| `src/domains/route/models/persisted.ts`                | `PersistedRoute`, `TransitMode`, `RouteSource` types  |
| `src/domains/route/repositories/RouteRepository.ts`    | `RouteRepository` extending `BaseRepository`          |
| `src/domains/route/services/RouteComputeService.ts`    | Orchestrates ORS + haversine + geocoding              |
| `src/domains/route/services/HaversineService.ts`       | Pure math: distance, bearing, duration estimate       |
| `src/domains/route/services/OrsClient.ts`              | OpenRouteService HTTP client                          |
| `src/domains/route/services/GeocodingService.ts`       | Geocode location names to lat/lng via ORS             |
| `src/domains/route/services/TransitClassifier.ts`      | Distance heuristic + transport item inference         |
| `src/domains/route/stores/route-layer-store.ts`        | Pinia store: reactive routes, gaps, recomputation     |
| `src/shared/db/migrations/002-routes-table.ts`         | New migration: `routes` table                         |
| `src/shared/db/migrations/index.ts`                    | Register migration 002                                |
| `src/domains/itinerary/repositories/ItemRepository.ts` | Add `updateLocation()` method for geocoding writeback |
| `src/domains/trip/stores/trip-context-store.ts`        | No changes -- RouteLayerStore subscribes to it        |

**Data Model Changes**:

New `routes` table (migration 002):

```sql
CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL,
  from_item_id TEXT NOT NULL,
  to_item_id TEXT NOT NULL,
  from_day_id TEXT NOT NULL,
  to_day_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  mode_override INTEGER NOT NULL DEFAULT 0,
  distance_m REAL NOT NULL,
  duration_s REAL NOT NULL,
  geometry TEXT,
  source TEXT NOT NULL,
  cross_day INTEGER NOT NULL DEFAULT 0,
  stale INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
  FOREIGN KEY (from_item_id) REFERENCES items(id) ON DELETE CASCADE,
  FOREIGN KEY (to_item_id) REFERENCES items(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_routes_trip_id ON routes(trip_id);
CREATE INDEX IF NOT EXISTS idx_routes_from_item ON routes(from_item_id);
CREATE INDEX IF NOT EXISTS idx_routes_to_item ON routes(to_item_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_routes_pair ON routes(from_item_id, to_item_id);
```

**API Contracts**: None -- this is a local data layer. ORS is the only external HTTP dependency.

**Dependencies**:

- OpenRouteService API (free tier: 40 req/min, 2000 req/day for directions)
- ORS Geocoding API (for location name resolution)
- No new npm packages required (fetch API for HTTP, all math is hand-rolled)

**Risks**:

| Risk                                                      | Likelihood | Mitigation                                                                                              |
| :-------------------------------------------------------- | :--------- | :------------------------------------------------------------------------------------------------------ |
| ORS rate limit exceeded during bulk trip import           | Medium     | Queue requests with rate limiter (max 30 req/min headroom); batch where possible                        |
| Geocoding returns wrong location for ambiguous name       | Medium     | Prefer items that have `place_id`; for name-only items, bias search toward trip destination coordinates |
| Stale routes accumulate if recomputation fails repeatedly | Low        | Cap retry attempts per route; expose error state in gap list                                            |
| Large trips (50+ items) cause slow initial computation    | Low        | Compute visible routes first (viewport-aware priority), background-fill the rest                        |

---

## Acceptance Scenarios

```gherkin
Feature: Route Data Layer
  As a trip planner
  I want computed routes between consecutive itinerary items
  So that the map can render paths and I can see travel estimates

  Background:
    Given the app is loaded
    And the database contains a trip "Japan 2026" with slug "japan-2026"
    And Day 1 has items:
      | name             | type     | lat      | lng       | sort_order |
      | Tokyo Tower      | activity | 35.6586  | 139.7454  | 0          |
      | Lunch at Tsuta   | meal     | 35.6932  | 139.7044  | 1          |
      | Shibuya Crossing | activity | 35.6595  | 139.7004  | 2          |

  Rule: Routes are computed between consecutive items with coordinates

    Scenario: Happy path -- all items have coordinates
      Given the trip "japan-2026" is loaded
      When the route layer finishes computation
      Then the route store should contain 2 routes:
        | from             | to               |
        | Tokyo Tower      | Lunch at Tsuta   |
        | Lunch at Tsuta   | Shibuya Crossing |
      And each route should have distance_m > 0
      And each route should have duration_s > 0

    Scenario: Item without coordinates is skipped
      Given Day 1 also has item "Free Time" of type "rest" with no location at sort_order 1
      When the route layer finishes computation
      Then the gap list should contain an entry for "Tokyo Tower" to "Free Time"
      And the gap list should contain an entry for "Free Time" to "Lunch at Tsuta"

  Rule: Geocoding resolves missing coordinates before giving up

    Scenario: Item with address but no lat/lng gets geocoded
      Given Day 1 has item "Meiji Shrine" with address "1-1 Yoyogikamizonocho, Shibuya" but no lat/lng
      When the route layer attempts to compute routes
      Then "Meiji Shrine" should have lat/lng populated on the item record
      And a route should exist connecting to "Meiji Shrine"

    Scenario: Geocoding fails gracefully
      Given Day 1 has item "Mystery Place" with address "xyzzy nonexistent" and no lat/lng
      When the route layer attempts to compute routes
      Then the gap list should show "Mystery Place" with reason "geocoding_failed"
      And "Mystery Place" should still have no lat/lng on the item record

  Rule: Transit mode is auto-classified with user override

    Scenario Outline: Distance-based mode classification
      Given two consecutive items are <distance_km> km apart
      When the route is computed
      Then the route mode should be "<expected_mode>"

      Examples:
        | distance_km | expected_mode |
        | 0.5         | walk          |
        | 15          | drive         |
        | 800         | flight        |

    Scenario: User overrides transit mode
      Given a route exists between "Tokyo Tower" and "Lunch at Tsuta" with mode "walk"
      When the user sets the route mode to "cycle"
      Then the route mode should be "cycle"
      And the route mode_override should be true
      When "Lunch at Tsuta" is reordered
      Then the recomputed route should retain mode "cycle"

    Scenario: Transport item infers transit mode
      Given Day 1 has items in order: "Tokyo Station", "Shinkansen to Kyoto" (transport), "Kyoto Station"
      When the route layer computes the route from "Tokyo Station" to "Kyoto Station"
      Then the route mode should be "transit"

  Rule: Routes recompute on item changes with debounce

    Scenario: Rapid edits are debounced
      Given routes have been computed for Day 1
      When I reorder 3 items within 1 second
      Then only 1 recomputation cycle should execute (after 2s settle)
      And the final routes should reflect the new item order

    Scenario: Stale routes are shown until replaced
      Given routes have been computed for Day 1
      When I move "Lunch at Tsuta" to a different position
      Then the existing routes should be marked stale but still readable
      When the recomputation completes
      Then the stale routes should be replaced with fresh ones

  Rule: Cross-day routes connect consecutive days

    Scenario: Route bridges day boundary
      Given Day 1 ends with "Hotel Shinagawa" at 35.6284, 139.7387
      And Day 2 starts with "Tsukiji Market" at 35.6654, 139.7707
      When the route layer finishes computation
      Then a route should exist from "Hotel Shinagawa" to "Tsukiji Market"
      And that route should have cross_day = true

  Rule: Online and offline computation sources

    Scenario: ORS provides full geometry when online
      Given the device has network connectivity
      When the route layer computes a route
      Then the route source should be "ors"
      And the route geometry should be a valid GeoJSON LineString

    Scenario: Haversine fallback when offline
      Given the device has no network connectivity
      When the route layer computes a route
      Then the route source should be "haversine"
      And the route geometry should be null
      And the route distance_m should be the haversine great-circle distance

    Scenario: Cached ORS routes work offline
      Given a route was previously computed via ORS with geometry
      And the device loses network connectivity
      When the route layer loads
      Then the previously computed route should still have its ORS geometry
```

---

## Task Breakdown

| ID   | Task                                                                                                                                | Priority | Dependencies | Status  |
| :--- | :---------------------------------------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Define `PersistedRoute`, `TransitMode`, `RouteSource` types in `src/domains/route/models/persisted.ts`                              | High     | None         | pending |
| T1.1 | Add `routeToRow` / `routeFromRow` mapper functions in `src/domains/route/mappers/row-fns.ts`                                        | High     | T1           | pending |
| T2   | Create migration 002: `routes` table with indexes                                                                                   | High     | T1           | pending |
| T2.1 | Register migration 002 in `src/shared/db/migrations/index.ts`                                                                       | High     | T2           | pending |
| T3   | Implement `RouteRepository` extending `BaseRepository` with `findByTripId`, `findByItemPair`, `markStaleByItemId`, `deleteByTripId` | High     | T1, T2       | pending |
| T4   | Implement `HaversineService`: distance, bearing, estimated duration by mode                                                         | High     | T1           | pending |
| T5   | Implement `TransitClassifier`: distance heuristic + transport item inference                                                        | High     | T4           | pending |
| T6   | Implement `GeocodingService`: ORS geocode API client, coordinate writeback to item                                                  | High     | None         | pending |
| T6.1 | Add `updateLocation()` method to `ItemRepository` for geocoding writeback                                                           | High     | T6           | pending |
| T7   | Implement `OrsClient`: directions API client, geometry extraction, error handling                                                   | High     | T1           | pending |
| T8   | Implement `RouteComputeService`: orchestrates item pair extraction, geocoding, classification, ORS/haversine, persistence           | High     | T3-T7        | pending |
| T8.1 | Item pair extraction logic: consecutive within-day + cross-day pairs                                                                | High     | T8           | pending |
| T8.2 | Stale route management: mark stale, skip unchanged pairs, respect mode overrides                                                    | High     | T8           | pending |
| T9   | Implement `RouteLayerStore` (Pinia): subscribe to TripContextStore, debounced watcher, expose routes/gaps                           | High     | T8           | pending |
| T10  | Unit tests: HaversineService, TransitClassifier, route pair extraction                                                              | High     | T4, T5, T8.1 | pending |
| T11  | Integration tests: RouteRepository CRUD, migration 002, RouteComputeService with mock ORS                                           | High     | T3, T8       | pending |
| T12  | Integration tests: RouteLayerStore reactivity, debounce behavior, gap tracking                                                      | High     | T9           | pending |

---

## Exit Criteria

- [ ] All Must-Have scenarios pass in CI
- [ ] No regressions on F2.1-F2.4 features (trip context, viewport, day view, list view)
- [ ] Haversine calculations match reference values within 0.1%
- [ ] Routes persist across app restart (SQLite round-trip)
- [ ] Offline fallback works: routes compute via haversine when ORS is unreachable
- [ ] Debounce prevents >1 computation cycle for rapid successive edits
- [ ] Cross-day routes are correctly computed and flagged
- [ ] Geocoding writeback enriches items without overwriting user-set coordinates

---

## References

- Issue: [#121 - F2.5: Route Data Layer](https://github.com/Kiriketsuki/trKip-planner/issues/121)
- Parent epic: [#3 - Epic 2: Itinerary Planner](https://github.com/Kiriketsuki/trKip-planner/issues/3)
- Depends on: F2.1 (Trip Viewport Store), F2.3 (Item CRUD & Editor)
- Consumed by: Epic 3 (Interactive Map)
- OpenRouteService API: https://openrouteservice.org/dev/#/api-docs
- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md`

---

_Authored by: Clault KiperS 4.6_
