# Epic 3: Interactive Map

## Overview

**User Story**: As a trip planner, I want a map-centric planning surface so that I can discover places, pin them, assign them to days, and visualize my full itinerary spatially — all without Google dependencies.

**Problem**: The app currently has no map. Trip planning is purely list-based, making it impossible to understand spatial relationships between stops, discover nearby POIs, or visualize travel routes. The map is the missing hub that ties discovery to planning.

**Out of Scope**:

- Turn-by-turn navigation (that is Epic 6: Live Trip Mode)
- Collaborative real-time map editing (Epic 8: Sharing & Community)
- Native mobile map SDK (Capacitor MapLibre plugin) — this epic uses the web GL canvas only
- Tile authoring workflow — QGIS map design is a separate content pipeline, not an app feature

---

## Success Condition

> This epic is complete when a user can open a trip, see all itinerary items as pins on a MapLibre map with pegboard-style route threads, discover and add POIs from Overpass/Foursquare, view a coverage heatmap, toggle Mapillary street-level imagery, and export all map data in the `.trkip` format — all working offline after initial tile/POI download.

---

## Open Questions

| #   | Question                                                                             | Raised By  | Resolved                              |
| :-- | :----------------------------------------------------------------------------------- | :--------- | :------------------------------------ |
| 1   | QGIS tile authoring pipeline — how will PMTiles shards be built and hosted?          | Brainstorm | [ ] Deferred to content pipeline work |
| 2   | Foursquare API key management for production — proxy vs client-side restricted key?  | Design     | [ ]                                   |
| 3   | PMTiles regional shard granularity — per-country, per-city, or per-destination bbox? | Design     | [ ] Will prototype and measure sizes  |

---

## Scope

### Must-Have (Phase 1 — MVP)

- **F3.1 MapLibre GL base map**: MapLibre GL JS renders inside `MapResizablePanel` with PMTiles tile source from CDN. Viewport fitted to trip destinations on first open, persisted per-trip on subsequent opens. Graceful offline banner when no tile cache exists. Trip-scoped regional tile download with user consent, auto-delete after trip end date.
  - _AC_: Map renders at all panel states; tiles load from `VITE_PMTILES_URL`; no Google dependencies.

- **F3.2 Itinerary markers**: Every `PersistedItem` with coordinates renders as a coloured pin marker (day-coloured, pegboard style). Clustered at low zoom. Tap opens a floating bottom-sheet card. Day selection highlights active day's pins and dims others. Reactive to item changes.
  - _AC_: Items with coords show as pins; items without coords are omitted; cluster at zoom < 10; day filter works; edits update position reactively.

- **F3.3 Route visualization**: Existing computed routes render as coloured polylines ("threads"). Active day full-opacity at close zoom; all days muted at distant zoom. Stale routes shown dashed. Null-geometry routes show great-circle fallback dotted line. Tap route for tooltip (mode, distance, duration).
  - _AC_: Non-null geometry routes render; stale = dashed; zoom-based day scoping; gap fallback visible.

### Must-Have (Phase 2 — Full Planning)

- **F3.4 POI discovery**: Text search and category filters via Overpass API. Foursquare enrichment (rating, photos, hours). Pin-as-primitive: POI results are `source: 'poi'` pins. "Add to Day" promotes to itinerary item. `PoiDataSource` interface for future ad sources. Offline degrades to cached/OSM-only data.
  - _AC_: Search returns POI pins; enrichment shown when online; add-to-day creates item; offline uses cache.

- **F3.5 Coverage heatmap**: Toggle between "discovery" mode (POI density for areas you haven't planned) and "coverage" mode (your itinerary item density). Computed in Web Worker. Respects day filter.
  - _AC_: Two modes render distinct heatmaps; toggle in layer control; doesn't block main thread.

- **F3.6 Reviews integration**: Foursquare tips and aggregate rating shown in pin bottom sheet for POIs with a `place_id`. Session-cached in memory. Hidden when offline.
  - _AC_: Up to 3 tips shown; online-only; no error state when offline.

- **F3.8 Map data in .trkip**: Export gains a `map` block with pins, routes, POI metadata, and tile region references. Import upserts pins and stores tile references. Validated with Zod schema. Legacy files without `map` block remain valid.
  - _AC_: Exported file includes map block; imported file creates pins; legacy import unaffected.

### Should-Have

- **S3.1**: Long-press on empty map drops a `user`-source pin with name prompt
- **S3.2**: Pinboard pins (unassigned) have distinct visual treatment
- **S3.3**: Drag-to-reorder items in slide-over triggers route recomputation
- **S3.4**: "Fit to day" button pans/zooms to contain a selected day's items
- **S3.5**: Accessibility — ARIA labels on interactive map elements, keyboard affordances

### Nice-to-Have

- **N3.1**: Animated route playback — thread draws progressively in chronological order
- **N3.2**: Offline tile health indicator (download status, region size, expiry)
- **N3.3**: Deep-link URL from pin bottom sheet (`/map?pin=<id>`)
- **N3.4**: "Suggest gap fill" — midpoint POI query when consecutive items have no route
- **N3.5**: Smooth transition animation when expanding MapResizablePanel
- **F3.7 Street-level imagery**: Toggleable Mapillary layer with lazy-loaded viewer. Off by default, online-only.

---

## Technical Plan

### Affected Components

```
src/domains/map/                         ← NEW domain, primary planning surface
├── models/
│   ├── persisted.ts                     ← PersistedPin, PinSource, PinLocation, PoiEnrichment
│   └── tile-region.ts                   ← TileRegion, TileRegionStatus
├── repositories/
│   └── PinRepository.ts                 ← extends BaseRepository<PersistedPin>
├── mappers/
│   └── pin-row-fns.ts                   ← pinToRow / pinFromRow pure functions
├── stores/
│   ├── use-map-core.ts                  ← Pinia: MapLibre instance, viewport, PMTiles
│   ├── use-pin-store.ts                 ← Pinia: Pin CRUD, pinboard, promotion
│   └── use-tile-manager.ts              ← Pinia: PMTiles download/delete lifecycle
├── composables/
│   ├── use-map-orchestrator.ts          ← lifecycle, layer coordination, zoom switching
│   ├── use-marker-layer.ts              ← itinerary pin markers, clustering, day filter
│   ├── use-route-layer.ts              ← thread rendering, zoom-based day scoping
│   ├── use-poi-layer.ts                ← Overpass + Foursquare, category search
│   ├── use-heatmap-layer.ts            ← POI density / coverage heatmap
│   └── use-streetlevel-layer.ts        ← Mapillary toggle (Phase 2 nice-to-have)
├── services/
│   ├── OverpassClient.ts               ← Overpass API query builder
│   ├── FoursquarePoiSource.ts          ← PoiDataSource impl for Foursquare Places API
│   └── MapExportService.ts             ← .trkip map block builder
├── workers/
│   └── heatmap.worker.ts              ← Web Worker for kernel density computation
├── utils/
│   └── day-colours.ts                  ← 12-colour palette, getDayColour(index)
├── components/
│   ├── MapCanvas.vue                   ← mounts MapLibre GL, pure canvas wrapper
│   ├── MapLayerControl.vue             ← floating top-right: heatmap, POI, street toggles
│   ├── DayChipBar.vue                  ← floating bottom: day chips
│   ├── PinBottomSheet.vue              ← slide-up card on pin tap
│   │   ├── PinItineraryActions.vue     ← "Open in itinerary", "Edit"
│   │   ├── PinPoiDetails.vue           ← enrichment: rating, hours, photo
│   │   └── PinReviews.vue              ← Foursquare tips (F3.6)
│   ├── PinboardPanel.vue              ← unassigned pins list
│   ├── ItinerarySlideOver.vue         ← reuses DayList + ItemRow from itinerary domain
│   └── OfflineBanner.vue              ← shown when offline with no tile cache
└── views/
    └── MapView.vue                     ← REPLACE placeholder with full layout

src/domains/itinerary/components/
└── MapResizablePanel.vue               ← MODIFY: replace placeholder slot content

src/shared/db/migrations/
├── 003-pins-table.ts                   ← NEW migration
└── index.ts                            ← MODIFY: register migration 003

src/domains/trip-data/                  ← MODIFY for .trkip export/import
├── builders/                           ← add MapExportService call
└── adapters/                           ← add map block import handling
```

### Data Model Changes

**New table: `pins`** (migration 003)

```sql
CREATE TABLE IF NOT EXISTS pins (
  id           TEXT PRIMARY KEY,
  trip_id      TEXT NOT NULL,
  source       TEXT NOT NULL CHECK(source IN ('user','poi','itinerary')),
  day_id       TEXT,
  sort_order   INTEGER,
  lat          REAL NOT NULL,
  lng          REAL NOT NULL,
  name         TEXT,
  address      TEXT,
  place_id     TEXT,
  poi_data     TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
  FOREIGN KEY (day_id)  REFERENCES days(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_pins_trip_id     ON pins(trip_id);
CREATE INDEX IF NOT EXISTS idx_pins_day_id      ON pins(day_id);
CREATE INDEX IF NOT EXISTS idx_pins_trip_source ON pins(trip_id, source);
```

**New TypeScript models:**

```typescript
export type PinSource = 'user' | 'poi' | 'itinerary'

export interface PinLocation {
  readonly lat: number
  readonly lng: number
  readonly name?: string
  readonly address?: string
  readonly place_id?: string
}

export interface PoiEnrichment {
  readonly fsq_id: string
  readonly name: string
  readonly categories: readonly { id: number; name: string; icon_url: string }[]
  readonly rating?: number
  readonly price?: 1 | 2 | 3 | 4
  readonly hours?: { open_now: boolean; display: string }
  readonly photo_url?: string
  readonly tips_count?: number
  readonly tips?: readonly { id: string; text: string; created_at: string }[]
  readonly fetched_at: string
}

export interface PersistedPin {
  readonly id: string
  readonly trip_id: string
  readonly source: PinSource
  readonly day_id: string | null
  readonly sort_order: number | null
  readonly location: PinLocation
  readonly poi_data: PoiEnrichment | null
  readonly created_at: string
  readonly updated_at: string
}

export interface TileRegion {
  readonly id: string
  readonly trip_id: string
  readonly name: string
  readonly bbox: [number, number, number, number]
  readonly zoom_min: number
  readonly zoom_max: number
  readonly pmtiles_url: string
  readonly bytes_estimate: number
  readonly status: 'remote' | 'downloading' | 'available' | 'expired'
  readonly downloaded_at: string | null
  readonly expires_at: string
}
```

### API Contracts

**Overpass API** (POI geometry):

- `POST https://overpass-api.de/api/interpreter`
- Body: `data=[out:json][timeout:10];(node["amenity"~"..."](bbox););out center 50;`
- Response: `{ elements: OverpassElement[] }` where each element has `id, lat, lon, tags`

**Foursquare Places API** (POI enrichment):

- `GET https://api.foursquare.com/v3/places/search?ll={lat},{lng}&query={text}&limit=20`
- Header: `Authorization: ${VITE_FSQ_API_KEY}`
- Response: `{ results: FoursquarePlace[] }` with `fsq_id, name, categories, rating, hours, photos`

**Foursquare Tips API** (reviews):

- `GET https://api.foursquare.com/v3/places/{fsq_id}/tips?limit=3`
- Response: `{ results: FoursquareTip[] }` with `id, text, created_at`

**Mapillary Graph API** (street-level coverage):

- `GET https://graph.mapillary.com/images?fields=id,geometry,captured_at&bbox={bbox}&access_token={VITE_MAPILLARY_TOKEN}`
- Response: GeoJSON FeatureCollection of image points

**PoiDataSource interface** (extensible for ads):

```typescript
export interface PoiDataSource {
  readonly priority: number
  readonly name: string
  canEnrich(pin: PersistedPin): boolean
  fetchEnrichment(pin: PersistedPin): Promise<PoiEnrichment | null>
}
```

### Dependencies

- `maplibre-gl` — map rendering engine (NEW dependency)
- `pmtiles` — PMTiles protocol for MapLibre (NEW dependency)
- `mapillary-js` — street-level viewer, lazy-loaded (NEW dependency, Phase 2)
- Existing: `route-layer-store`, `RouteComputeService`, `OrsClient`, `ItemRepository`, `trip-context-store`
- Env vars: `VITE_PMTILES_URL`, `VITE_FSQ_API_KEY`, `VITE_MAPILLARY_TOKEN`

### Risks

| Risk                                                                   | Severity | Mitigation                                                                                   |
| :--------------------------------------------------------------------- | :------- | :------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| MapLibre GL bundle size (~800KB gz) inflates initial load              | High     | Lazy-import only when map route is activated via dynamic import                              |
| Foursquare API key exposed in client bundle                            | High     | Restrict key to app origin in Foursquare console; document proxy route option for production |
| MapLibre `Map` object conflicts with Vue reactivity (non-serialisable) | Medium   | Use `shallowRef<Map                                                                          | null>`— never`ref` — to prevent Vue proxying internals |
| Overpass API rate limiting / downtime                                  | Medium   | 10s timeout; "search unavailable" state; configurable self-hosted URL via env var            |
| OPFS not available in Safari < 17.4 for tile storage                   | Medium   | Detect support; fall back to Cache API; inform user if neither available                     |
| PMTiles CDN latency on first tile load                                 | Medium   | Service Worker with `staleWhileRevalidate` strategy for tile bytes                           |
| Heatmap computation blocking main thread                               | Low      | Offload to Web Worker via Vite `?worker` import                                              |

---

## Acceptance Scenarios

```gherkin
Feature: MapLibre GL base map (F3.1)
  As a trip planner
  I want a live map in the planning view
  So that I can see my trip spatially

  Background:
    Given the app is loaded
    And the database contains a trip "Japan Spring 2026" with slug "japan-2026"
    And that trip has destinations "Tokyo" at (35.68,139.69) and "Kyoto" at (35.01,135.77)

  Scenario: Map renders when panel is expanded
    Given I navigate to "/trips/japan-2026"
    When I expand the map panel to "partial"
    Then a MapLibre GL canvas should be visible
    And the map should display tiles from the PMTiles source

  Scenario: Viewport fits trip destinations on first open
    Given I have never opened the map for "japan-2026"
    When I expand the map panel
    Then the viewport should contain both Tokyo and Kyoto
    And the zoom level should be between 7 and 11

  Scenario: Viewport state is restored on subsequent opens
    Given I have previously viewed the map for "japan-2026" at zoom 14 centred on (35.68, 139.69)
    When I navigate away and return to the map
    Then the viewport should restore to zoom 14 at (35.68, 139.69)

  Scenario: Graceful offline with no tile cache
    Given the device is offline
    And no tile cache exists for "japan-2026"
    When I expand the map panel
    Then an offline banner should be visible
    And the map container should not throw a JavaScript error

  Scenario: Collapse hides the live canvas
    Given the map is visible in "partial" mode
    When I click the Collapse button
    Then the canvas should not be in the DOM
    And the 12px drag handle should remain visible
```

```gherkin
Feature: Itinerary markers (F3.2)
  As a trip planner
  I want my planned items to appear as pins on the map
  So that I can see my itinerary spatially

  Background:
    Given the map is open for "japan-2026"
    And Day 1 has item "Shinjuku Gyoen" at (35.685, 139.710)
    And Day 1 has item "Ramen Ichiran" at (35.659, 139.700)
    And Day 2 has item "Fushimi Inari" at (34.967, 135.772)

  Scenario: Items with coordinates render as pins
    Then I should see 3 pin markers on the map
    And "Shinjuku Gyoen" and "Ramen Ichiran" pins should be Day 1 colour
    And "Fushimi Inari" pin should be Day 2 colour

  Scenario: Item without coordinates is not shown
    Given Day 1 also has item "Misc errands" with no location
    Then the map should still show exactly 3 pins

  Scenario: Clustering at low zoom
    Given the zoom level is 8
    Then Day 1 pins should merge into a single cluster marker
    And the cluster marker should display "2"

  Scenario: Tap cluster zooms to fit members
    Given Day 1 pins are clustered
    When I tap the cluster marker
    Then the viewport should zoom to contain both Day 1 pins
    And individual pin markers should appear

  Scenario: Tap pin opens bottom sheet
    When I tap the "Shinjuku Gyoen" pin
    Then a bottom sheet should appear showing "Shinjuku Gyoen"
    And the sheet should show item time and category

  Scenario: Day selection dims other days
    When I tap the Day 1 chip in the chip bar
    Then Day 1 pins should be full-size and full-opacity
    And Day 2 pins should be dimmed

  Scenario: Edited item location updates marker reactively
    When I edit "Shinjuku Gyoen" to move it to (35.690, 139.720)
    Then the pin marker should move to the new position without page reload
```

```gherkin
Feature: Route visualization (F3.3)
  As a trip planner
  I want to see routes between my planned stops
  So that I understand the travel flow of my trip

  Background:
    Given the map is open for "japan-2026"
    And a computed route exists from "Shinjuku Gyoen" to "Ramen Ichiran" with walk geometry
    And a stale route exists from "Ramen Ichiran" to "Fushimi Inari" with drive geometry

  Scenario: Non-stale route renders as solid polyline
    Then a solid coloured line should connect "Shinjuku Gyoen" to "Ramen Ichiran"
    And the line colour should match Day 1 colour

  Scenario: Stale route renders as dashed polyline
    Then a dashed line should connect "Ramen Ichiran" to "Fushimi Inari"

  Scenario: Active day routes full-opacity at close zoom
    Given zoom level is 14 and Day 1 is the active day
    Then the Day 1 route should have opacity 1.0 and stroke width 4px
    And no Day 2 routes should be visible

  Scenario: All routes visible at distant zoom
    Given zoom level is 8
    Then both Day 1 and Day 2 routes should be visible
    And non-active day routes should have opacity 0.25

  Scenario: Tap route shows tooltip
    When I tap the walk route between "Shinjuku Gyoen" and "Ramen Ichiran"
    Then a tooltip should show walk icon, distance, and duration

  Scenario: Missing geometry shows great-circle fallback
    Given a route from "A" to "B" has null geometry
    Then a dotted straight line should connect those two items
```

```gherkin
Feature: POI discovery (F3.4)
  As a trip planner
  I want to discover nearby points of interest on the map
  So that I can find and add interesting places to my itinerary

  Background:
    Given the map is open for "japan-2026"
    And the device is online

  Scenario: Text search returns POI pins
    When I type "ramen" in the map search bar
    Then POI pins should appear on the map for ramen shops in the viewport
    And POI pins should be visually distinct from itinerary pins

  Scenario: Category filter shows relevant POIs
    When I activate the "food" category filter
    Then restaurant/cafe/bar nodes in the viewport should appear as POI pins

  Scenario: Tap POI pin shows enriched bottom sheet
    Given a POI pin "Ichiran Ramen" has Foursquare data with rating 8.5
    When I tap that POI pin
    Then the bottom sheet should show name, rating "8.5", and hours

  Scenario: Add POI to day creates itinerary item
    Given the POI bottom sheet for "Ichiran Ramen" is open
    When I tap "Add to Day 1"
    Then a new PersistedItem should be created for Day 1
    And the POI pin should convert to an itinerary pin colour

  Scenario: Offline POI uses cached data
    Given "Ichiran Ramen" was previously fetched and cached
    And the device is now offline
    When I tap the "Ichiran Ramen" pin
    Then the bottom sheet should show the cached rating and hours

  Scenario: Offline with no cache shows OSM-only data
    Given the device is offline and no Foursquare data is cached
    When I tap a newly discovered POI pin
    Then the bottom sheet should show OSM name and category only
    And the reviews section should be hidden
```

```gherkin
Feature: Coverage heatmap (F3.5)
  As a trip planner
  I want a heatmap showing where I haven't planned yet
  So that I can discover underexplored areas of my destination

  Background:
    Given the map is open for "japan-2026"

  Scenario: Discovery mode shows POI density minus coverage
    When I toggle the heatmap to "discovery" mode
    Then hot zones should appear where many POIs exist but few itinerary items are planned

  Scenario: Coverage mode shows itinerary density
    When I toggle the heatmap to "coverage" mode
    Then warm zones should appear where itinerary items are clustered

  Scenario: Day filter scopes coverage mode
    Given Day 1 is selected and heatmap is in "coverage" mode
    Then only Day 1 items contribute to the heatmap density

  Scenario: Heatmap hidden when panel collapsed
    Given the map panel is in collapsed state
    Then the heatmap layer should not render
```

```gherkin
Feature: Map data in .trkip export (F3.8)
  As a trip planner
  I want my map data included in the .trkip file
  So that the file is a self-contained trip artifact with full spatial context

  Background:
    Given the trip "japan-2026" has 5 pins, 3 routes, and 2 tile regions

  Scenario: Export includes map block
    When I export the trip as .trkip
    Then the file should contain a "map" top-level key
    And "map.pins" should contain 5 pin objects with location and poi_data
    And "map.tile_regions" should contain 2 region references
    And "map.poi_cache" should contain enrichment data keyed by place_id

  Scenario: Import with map block creates pins
    Given I have a .trkip file with a "map" block containing 3 pins
    When I import the file
    Then 3 pin records should be created in the pins table

  Scenario: Import legacy file without map block succeeds
    Given I have a .trkip file without a "map" key
    When I import the file
    Then the import should succeed without errors
    And no pin records should be created
```

---

## Task Breakdown

| ID                          | Task                                                                                    | Priority | Dependencies     | Status  |
| :-------------------------- | :-------------------------------------------------------------------------------------- | :------- | :--------------- | :------ |
| **Phase 1 — MVP**           |                                                                                         |          |                  |         |
| T1                          | **Database foundation**                                                                 |          |                  |         |
| T1.1                        | Write migration `003-pins-table.ts`, register in index                                  | High     | None             | pending |
| T1.2                        | Create `map/models/persisted.ts` — PersistedPin, PinSource, PinLocation, PoiEnrichment  | High     | None             | pending |
| T1.3                        | Create `map/models/tile-region.ts` — TileRegion, TileRegionStatus                       | High     | None             | pending |
| T1.4                        | Create `map/repositories/PinRepository.ts` extending BaseRepository                     | High     | T1.1, T1.2       | pending |
| T1.5                        | Create `map/mappers/pin-row-fns.ts` — pinToRow / pinFromRow                             | High     | T1.2             | pending |
| T2                          | **MapLibre GL core (F3.1)**                                                             |          |                  |         |
| T2.1                        | Add `maplibre-gl` and `pmtiles` npm packages                                            | High     | None             | pending |
| T2.2                        | Create `map/stores/use-map-core.ts` — Pinia store with shallowRef Map, PMTiles protocol | High     | T2.1             | pending |
| T2.3                        | Create `map/components/MapCanvas.vue` — mount/destroy lifecycle                         | High     | T2.2             | pending |
| T2.4                        | Implement viewport persistence — localStorage per-trip, restore on open                 | High     | T2.2             | pending |
| T2.5                        | Implement offline detection — isOnline ref, OfflineBanner component                     | Med      | T2.2             | pending |
| T2.6                        | Replace `MapView.vue` placeholder with full layout composition                          | High     | T2.3             | pending |
| T2.7                        | Wire `MapCanvas` into `MapResizablePanel` slot, connect resize observer                 | High     | T2.3             | pending |
| T3                          | **Pin store and marker layer (F3.2)**                                                   |          |                  |         |
| T3.1                        | Create `map/stores/use-pin-store.ts` — Pinia store, Pin CRUD, pinboard, promoteToItem   | High     | T1.4             | pending |
| T3.2                        | Create `map/utils/day-colours.ts` — 12-colour palette utility                           | High     | None             | pending |
| T3.3                        | Create `map/composables/use-marker-layer.ts` — GeoJSON source + layers                  | High     | T2.2, T3.1       | pending |
| T3.4                        | Implement clustering in marker layer — MapLibre built-in cluster                        | High     | T3.3             | pending |
| T3.5                        | Create `DayChipBar.vue` — day chips with colour, active selection                       | High     | T3.2             | pending |
| T3.6                        | Create `PinBottomSheet.vue` — pin detail card on tap                                    | High     | T3.3             | pending |
| T3.7                        | Create `ItinerarySlideOver.vue` — reuse DayList + ItemRow                               | High     | T3.5             | pending |
| T4                          | **Route layer (F3.3)**                                                                  |          |                  |         |
| T4.1                        | Create `map/composables/use-route-layer.ts` — reads route-layer-store, renders lines    | High     | T2.2             | pending |
| T4.2                        | Implement zoom-based layer switching — active day vs all days                           | High     | T4.1             | pending |
| T4.3                        | Add stale-route dashed paint via MapLibre data-driven properties                        | Med      | T4.1             | pending |
| T4.4                        | Implement great-circle fallback for null-geometry routes                                | Med      | T4.1             | pending |
| T4.5                        | Wire tap handler — route tooltip with mode, distance, duration                          | Med      | T4.1             | pending |
|                             | **--- Phase 1 MVP complete at T4 ---**                                                  |          |                  |         |
| **Phase 2 — Full Planning** |                                                                                         |          |                  |         |
| T5                          | **POI discovery (F3.4)**                                                                |          |                  |         |
| T5.1                        | Create `map/services/OverpassClient.ts` — bbox query, tag filtering, offline handling   | High     | None             | pending |
| T5.2                        | Create `map/services/FoursquarePoiSource.ts` — PoiDataSource impl, request queue        | High     | T1.2             | pending |
| T5.3                        | Add `POI_SOURCES_KEY` injection key, provide in App.vue                                 | Med      | T5.2             | pending |
| T5.4                        | Create `map/composables/use-poi-layer.ts` — viewport query, enrichment, POI pins layer  | High     | T3.1, T5.1, T5.2 | pending |
| T5.5                        | Add category filter UI to `MapLayerControl.vue`                                         | Med      | T5.4             | pending |
| T5.6                        | Add "Add to Day" flow in `PinBottomSheet.vue` — day selector, promoteToItem             | High     | T3.6, T5.4       | pending |
| T6                          | **Coverage heatmap (F3.5)**                                                             |          |                  |         |
| T6.1                        | Create `map/workers/heatmap.worker.ts` — kernel density in Web Worker                   | Med      | None             | pending |
| T6.2                        | Create `map/composables/use-heatmap-layer.ts` — toggle, worker messaging, layer render  | Med      | T2.2, T6.1       | pending |
| T6.3                        | Wire heatmap toggle in `MapLayerControl.vue`                                            | Med      | T6.2             | pending |
| T7                          | **Tile manager (F3.1 download flow)**                                                   |          |                  |         |
| T7.1                        | Create `map/stores/use-tile-manager.ts` — Pinia store, regions in localStorage          | Med      | T1.3             | pending |
| T7.2                        | Implement download flow — fetch PMTiles shard, stream into OPFS/Cache API               | Med      | T7.1             | pending |
| T7.3                        | Implement expiry check — prompt deletion after trip end date                            | Med      | T7.1             | pending |
| T7.4                        | Wire tile manager into `use-map-core.ts` — prefer local tiles over CDN                  | Med      | T2.2, T7.1       | pending |
| T8                          | **Map data in .trkip export (F3.8)**                                                    |          |                  |         |
| T8.1                        | Create `map/services/MapExportService.ts` — buildMapBlock                               | Med      | T1.4, T7.1       | pending |
| T8.2                        | Extend .trkip export builder to include map block                                       | Med      | T8.1             | pending |
| T8.3                        | Extend .trkip import adapter to process map block                                       | Med      | T8.1             | pending |
| T8.4                        | Add Zod schema for map block validation                                                 | Med      | T8.1             | pending |
| T9                          | **Street-level view (F3.7, nice-to-have)**                                              |          |                  |         |
| T9.1                        | Add `VITE_MAPILLARY_TOKEN` env var documentation                                        | Low      | None             | pending |
| T9.2                        | Create `map/composables/use-streetlevel-layer.ts` — lazy Mapillary import               | Low      | T2.2             | pending |
| T9.3                        | Add street-level toggle to `MapLayerControl.vue`                                        | Low      | T9.2             | pending |
| T10                         | **Reviews integration (F3.6)**                                                          |          |                  |         |
| T10.1                       | Create `PinReviews.vue` — Foursquare tips in bottom sheet                               | Med      | T5.2             | pending |
| T10.2                       | Wire reviews into `PinBottomSheet.vue` when fsq_id present                              | Med      | T10.1, T3.6      | pending |
| T10.3                       | Offline handling — hide reviews section when disconnected                               | Low      | T10.1            | pending |

### Dependency Graph

```
T1 ──> T2 ──> T3 ──> T4  (Phase 1 MVP complete)
              |
              ├──> T5 ──> T6
              |    |
              |    └──> T10
              |
              ├──> T7
              |
              └──> T8 (needs T5, T7)

T9 depends only on T2 (standalone)
```

---

## Exit Criteria

### Phase 1 (MVP)

- [ ] All F3.1, F3.2, F3.3 acceptance scenarios pass in Playwright E2E tests
- [ ] `MapResizablePanel` existing height-persistence tests pass (no regression)
- [ ] Bundle size increase documented and within 900KB gz budget (lazy-loaded MapLibre chunk)
- [ ] App loads on Chrome, Firefox, Safari latest stable in offline mode with pre-warmed tile cache
- [ ] Zero Google-origin network requests during any map interaction
- [ ] All new TypeScript compiles with `vue-tsc --noEmit` zero errors
- [ ] No `any` types in new files

### Phase 2 (Full Planning)

- [ ] All F3.4 through F3.8 acceptance scenarios pass
- [ ] Foursquare enrichment degrades gracefully when API key absent
- [ ] Exported `.trkip` validates against `mapBlockSchema` Zod validator
- [ ] Imported `.trkip` with map block creates correct pin records
- [ ] Heatmap worker does not block main thread > 16ms on 500-item dataset
- [ ] `useTileManager.checkExpiry()` prompts deletion when trip end date is past
- [ ] All feature Gherkin files exist in `features/map/f3-*.feature`

---

## References

- Design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (Epic 3 section)
- GitHub issue: #4 ([Epic] Interactive Map)
- GitHub PR: #13 (epic: Interactive Map)
- Existing route pipeline: `src/domains/route/stores/route-layer-store.ts`
- Existing item model: `src/domains/itinerary/models/persisted.ts`
- MapLibre GL JS docs: https://maplibre.org/maplibre-gl-js/docs/
- PMTiles spec: https://github.com/protomaps/PMTiles
- Overpass API: https://wiki.openstreetmap.org/wiki/Overpass_API
- Foursquare Places API: https://docs.foursquare.com/developer/reference/places-api-overview

---

_Authored by: Clault KiperS 4.6_
