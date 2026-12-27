# F3.1 Save the map area for flight mode

**Proposed on 27 December 2026** for [offline trips](https://github.com/Kiriketsuki/tabiki/issues/10). This design extends the [base map](../2026-04-10-epic-3-interactive-map-design.md) for the web beta.

**Each phone saves its own OpenFreeMap tiles.** Show the size estimate before one tap. Keep street detail near stops and a smaller overview between cities. Read saved tiles first. With a signal, request only the missing detail in the current view.

The [locked share design](../../epic-8-sharing-community/f8-1-locked-share-link/2026-12-27-f8-1-locked-share-link-design.md) excludes offline maps. Firebase Hosting serves the app, and Firestore holds the locked trip. Firebase receives no map request or list of stops from this feature. Both the planner and the viewer can save a map without changing the trip.

## What the traveller sees

1. Show **Save map**, the area, tile count and estimated download before the tap. For the sample, show **About 21 MB. Allow about 34 MB on this phone, plus storage overhead.**
2. Explain that OpenFreeMap sees the requested areas. Show the maximum download of 50 MB. The tap starts the save. Show progress and **Cancel**.
3. Show **Ready for flight mode** only when the app can read the trip, bookings, included attachments and complete map. The device must also hold the offline copy of the app. List any missing files. A viewer sees **Not shared** for files the planner excluded.
4. Show the date and local time of the last successful trip save. For viewers, keep **Published** and **Checked** from the share design. Show **Map saved** separately. A failed check changes none of these times.
5. In flight mode, open any day. Show its stops, names, saved route lines and bookings. Outside street coverage, offer **Show overview**. Keep the list and pins usable if a tile fails.

## Permission and cost

The [OpenFreeMap terms](https://openfreemap.org/tos/) of 19 December 2026 permit offline use under these conditions.

> Your app may let users download areas for offline use if each download is:
>
> - at most 3,000 tiles and at most 50 MB

Use at most four parallel requests across the save. MapLibre GL JS uses the web rule. Send the browser `Referer` with [only the origin](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy#strict-origin). Send no trip id, link, stop name or booking. A native client must identify the app with a unique User-Agent. The terms also allow the default MapLibre Native downloader for concurrency.

Each extra area needs a separate user action. Never split a large trip into automatic downloads. Offer a smaller area first. Ask OpenFreeMap for permission before any other use.

The [public service](https://openfreemap.org/) costs nothing and offers no service guarantee. Keep visible credit and links to [OpenFreeMap](https://openfreemap.org/), [© OpenMapTiles](https://www.openmaptiles.org/) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) offline. Keep the license text with each bundled font.

## Measurements

I used the seven [Portugal day files](../../../../tests/fixtures/portugal-sample). They contain 40 stops at 26 distinct coordinate pairs. I excluded the two trip centres. One MB means 1,000,000 bytes.

| Street detail           | Unique tiles | OpenFreeMap gzip bodies | OpenFreeMap decoded bodies | Protomaps PMTiles file |
| ----------------------- | -----------: | ----------------------: | -------------------------: | ---------------------: |
| Zoom 13, 2 km each side |          141 |                11.22 MB |                   18.10 MB |                8.43 MB |
| Zoom 14, 2 km each side |          224 |                20.66 MB |                   33.70 MB |               11.67 MB |
| Zoom 15, 2 km each side |          484 |              No zoom 15 |                 No zoom 15 |               19.31 MB |

Choose zoom 14 for the beta. MapLibre [enlarges the top level](https://maplibre.org/maplibre-style-spec/sources/#maxzoom) at closer views. At zoom 14, extending each side to 4 km took 382 tiles and 29.31 MB of OpenFreeMap gzip data.

These measures exclude HTTP headers, cache overhead, attachments and the app. They do not measure disk use on a phone. Ten fresh saves at zoom 14 need 2,240 tile bodies, about 206.64 MB in total. Each phone starts its own download. The proposed size check adds 224 header requests per phone.

### Repeat the measurement

1. Read every item location in `day-*.trkip`. Start at zoom 0 and take the inclusive Web Mercator tile rectangle around all stops. Use the shortest longitude span. At zooms 6 to 9, add one tile on every side. Stop before a level takes the total above 300 tiles, or after zoom 9. Record the last complete level as the overview zoom. Above it through zoom 9, take each stop tile and its eight neighbours.
2. From zoom 10 through the chosen maximum, take the union of the tile rectangles around each stop. Extend latitude by `2 / 111.32` degrees each way. Extend longitude by that amount divided by the cosine of latitude. Round each corner down to an XYZ tile index. Count each zoom, column and row once.
3. Read the [OpenFreeMap weekly archive](https://github.com/hyperknot/openfreemap#full-planet-downloads) version `20261220_080001_pt` and the [Protomaps daily build](https://docs.protomaps.com/basemaps/downloads) `20261224.pmtiles` (4.15.2). Both providers rotate builds. New builds can give different results.
4. Use [Python pmtiles 3.8.2](https://pypi.org/project/pmtiles/3.8.2/) to find tile ids and fetch byte ranges. Sum gzip lengths and decoded lengths separately. Write each subset in tile id order with the original metadata. Read each tile back and compare its bytes with the source.

All 224 tiles matched in each zoom 14 file. OpenFreeMap gave 20,663,735 gzip bytes and 33,697,308 decoded bytes. The complete archives measured 20,666,173 bytes for OpenFreeMap and 11,672,553 for Protomaps. The table uses archive payloads as estimates for the public tile service.

On 27 December 2026, I checked the same version with one `HEAD` request per tile. The 86 tiles at zooms 0 to 9 totalled 7,360,974 gzip bytes. The 138 tiles at zooms 10 to 14 totalled 13,302,761 gzip bytes. Of these, the 55 tiles at zooms 10 to 13 totalled 3,858,050 gzip bytes.

### Offline drawing test

I used a separate Chromium page with MapLibre GL JS 5.22.0. I copied the 224 decoded OpenFreeMap tiles into Cache Storage. I disabled the network before I created the map. A [custom protocol](https://maplibre.org/maplibre-gl-js/docs/API/functions/addProtocol/) read the cache. The test used a 595-byte style and the 15,696-byte Source Sans 3 Latin regular font from the project.

At display zoom 16, I checked each distinct stop in a 390 by 800 pixel view. MapLibre drew transport lines at all 26 locations. It drew street names at 25, with no cache misses or map errors. Rossio showed 22 distinct names, including Calçada do Duque. Lisbon Airport showed no street name. Always show the stop name from the trip.

This test proves local drawing in Chromium. The app still needs a cold start test on both phones.

## Alternatives and hosting

| Option                                                                                       | Who prepares and stores the area                                                             | Result for ten people                                                                                                   |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| OpenFreeMap tiles in [Cache Storage](https://developer.mozilla.org/en-US/docs/Web/API/Cache) | Each phone selects tiles and stores complete responses. No server cuts a file.               | Free within the terms. Works for new trips. The tile service sees the area.                                             |
| One Protomaps PMTiles file per trip                                                          | The planner runs a local tool before travel. Each phone imports the file.                    | No hosting fee for direct file transfer. Smaller at zoom 14. The planner needs a computer and a separate delivery step. |
| Public regional packs                                                                        | A maintainer prepares generic city packs on a computer and deploys them on Firebase Hosting. | Free within the limits below. A manifest gives exact sizes before the tap. Each new destination needs a build.          |

For a private file, use [Protomaps extract](https://docs.protomaps.com/pmtiles/cli#extract) on a dated build. Cut the overview and the union of stop areas separately. Combine unique tile ids with one PMTiles writer. A single rectangle at street detail also downloads the land between cities. Follow the [download guidance](https://docs.protomaps.com/basemaps/downloads) and avoid hotlinks to planet files.

Keep the private file off the public host. Its tile selection reveals the trip area. Read a local file with [FileSource](https://pmtiles.io/typedoc/classes/FileSource.html) and register the archive with the [MapLibre protocol](https://docs.protomaps.com/pmtiles/maplibre). Use a matching [Protomaps v4 style, fonts and sprites](https://docs.protomaps.com/basemaps/maplibre) and credit OpenStreetMap. OpenFreeMap uses different layer names.

For public packs, the free plan of Firebase Hosting has [10 GB of storage and 2 GB for one file](https://firebase.google.com/docs/hosting/usage-quotas-pricing). It allows [360 MB of transfer a day](https://firebase.google.com/pricing), which the app files share. Ten downloads of the sample Protomaps file total 116.73 MB. This is about a third of the daily transfer. Download each pack once and read ranges locally. Keep all map files out of Firestore.

## Phone storage and loss

| Phone                                                                                               | Published ceiling                                  | When data can disappear                                                                                                                                      |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [iPhone Home Screen app, iOS 17 or later](https://webkit.org/blog/14403/updates-to-storage-policy/) | Up to 60% of total disk per origin and 80% overall | WebKit can remove a whole origin under storage pressure or above the overall quota. It normally starts with the least recent use.                            |
| [Android Chrome, normal mode](https://web.dev/articles/storage-for-the-web)                         | Up to 60% of total disk per origin and 80% overall | [Chrome](https://web.dev/articles/persistent-storage) can evict sites under storage pressure, starting with the least recent use. Users can clear site data. |

On a 64 GB phone, 60% gives a ceiling of 38.4 GB. Neither vendor promises that space. The database, attachments, app and map share the allowance.

[WebKit exempts the first-party Home Screen app](https://webkit.org/blog/11338/) from the seven-day tracking prevention rule. Safari keeps a separate store. On iPhone, open the share in the installed app and save there.

On the save tap, check `navigator.storage.estimate()` and request `persist()` if needed. Check the result. If the browser declines, save the map and record `persistent: false`. Warn that the phone may remove the map and that an installed app is safer. Leave room for the current copy during a replacement. Catch `QuotaExceededError` and offer **Remove saved map**. Never delete bookings to make room. Check files again at startup. If the whole origin disappears, restore a planner backup or reopen a live share online.

## What runs today

I traced [revision 0e96207](https://github.com/Kiriketsuki/tabiki/tree/0e9620790a96782d126fc8c2a6f1c8d68e3546c9). The default path never starts an archive download. The source and tests cannot establish whether anyone tried a private configuration.

| Code                                                                                                                                                      | What works                                                                                                                             | What is missing                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [TripMapSurface](../../../../src/domains/map/components/TripMapSurface.vue)                                                                               | A nonempty `VITE_PMTILES_URL` outside the JSON case enables registration and consent.                                                  | Every trip gets the same URL. The box uses destinations, the size starts at zero and the button shows no size.                                       |
| [Tile manager](../../../../src/domains/map/stores/use-tile-manager.ts)                                                                                    | Stores one region per trip in localStorage. Fetches a whole HTTPS response into `trkip-map-tiles`. Can match and delete it.            | A missing Cache API can still yield `available`. A cache miss can leave that state intact. Expiry drops metadata only.                               |
| [Map core](../../../../src/domains/map/stores/use-map-core.ts) and [canvas](../../../../src/domains/map/components/MapCanvas.vue)                         | Register the PMTiles protocol and load [Positron](https://tiles.openfreemap.org/styles/positron) by default.                           | The override goes into `style`. An archive needs a source inside a style. No reader connects the cache to MapLibre. The canvas disables attribution. |
| [Map export](../../../../src/domains/map/services/MapExportService.ts) and [export service](../../../../src/domains/trip-data/services/export-service.ts) | Export pins, place data and region metadata. The [import mapper](../../../../src/domains/trip-data/mappers/type-mapper.ts) reads pins. | No map bytes travel in the file. An imported status cannot prove local coverage. Never fetch a URL from an imported region.                          |
| [Tile tests](../../../../tests/unit/domains/map/use-tile-manager.test.ts) and [Workbox](../../../../vite.config.ts)                                       | Four store tests cover a mock response, URL checks and expiry. The app caches code and fonts.                                          | The mock returns the word `pmtiles`. No test there draws a tile. The precache pattern omits JSON and PBF.                                            |

## Save and draw

1. Build the tile list locally from day stops and pins. Wrap longitude at the date line. Flag stops without coordinates. Use a destination overview for a day with no coordinates. Save the highest complete overview zoom that fits the 300 tile budget, up to zoom 9. Above that level through zoom 9, include each stop tile and its eight neighbours. Keep street detail from zoom 10.
2. Estimate transfer from the two sample averages. Use 7,360,974 divided by 86 for zooms 0 to 9. For street detail use 13,302,761 divided by 138, or 3,858,050 divided by 55 for zoom 13. Estimate storage with the sample ratio of 33,697,308 to 20,663,735. Replace estimates with actual counts after the save. Density varies by city.
3. After the tap, resolve one version from [TileJSON](https://tiles.openfreemap.org/planet). Check the tile count and sum the [encoded lengths](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Encoding) with `HEAD` before fetching bodies. Reserve the size of each pending request. Include metadata and retries in the budget. Stop if a length is missing, changes or exceeds the remaining budget. Never exceed 3,000 tiles or 50,000,000 body bytes. Offer smaller coverage on failure.
4. Before a new save, remove abandoned copies for this trip. Keep its active cache. Store decoded tiles in a new cache under local keys. Put the decoded size in each response header. Record the trip, stop coordinates, tile list, source version, style version, bytes and time in a local manifest. Read every body before the manifest switch. At startup, check the keys and size headers without reading the bodies. On failure, discard the partial copy and keep the last good one.
5. Bundle a vector style with the app. The current Positron JSON also requests shaded raster tiles, sprites and three font faces. Omit shading and sprites. Draw pins from trip data. Load the local font before the map. Omit [glyphs](https://maplibre.org/maplibre-style-spec/glyphs/) and use a system fallback for other scripts. Cache the map code, worker and fonts with the app.
6. Register a cache reader before creating MapLibre. Serve the overview through the saved overview zoom and detail through zoom 14. Read each detail tile from the saved map first. With a signal, request missing tiles for the current view from OpenFreeMap. Use the version in the manifest. Never store those extra tiles. Without a signal or if a request fails, switch to the overview source when the view lacks detail. Set its `maxzoom` to the saved overview zoom. Never return a parent tile under a child key. Suppress online search, imagery and route calls in flight mode.
7. Recheck coverage after a trip update. Reuse tiles for time changes. Flag uncovered stops and offer **Update map**. Keep the last map until a replacement succeeds. Remove both bytes and metadata on explicit removal, trip deletion or a confirmed share stop. Keep the copy for an ended or unknown link.

The [original base map design](../2026-04-10-epic-3-interactive-map-design.md) calls for automatic removal after the trip. Replace that rule with a removal prompt. A return delay should not erase the map.

I checked tile `14/7775/6278` on version `20261220_080001_pt`. Both `HEAD` and `GET` returned 409,197 bytes in `Content-Length`, gzip and cross-origin access. This single check does not guarantee that every response has a length. Test this on both phones before choosing the final size check.

## Order of work

Write the failing Gherkin scenario or unit test first for each step.

| Step | Change                         | Passing test                                                                                                                                                                                            |
| ---- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Select areas and estimate size | The sample gives 224 unique tiles. Repeated stops add none. A date line crossing stays small. No tile request precedes the tap.                                                                         |
| 2    | Save a version with limits     | Mock four concurrent requests, a missing length, 3,001 tiles and 50,000,001 bytes. Reject excess before body downloads. Verify the browser sends only the origin.                                       |
| 3    | Commit and restore the cache   | Cancel, lose signal or fill storage. Keep the old map. Save despite denied persistence. Check for missing tiles at startup without reading bodies.                                                      |
| 4    | Render locally                 | In Chromium and WebKit, check accents, other scripts, airport labels and credit links. Pan past the edge. Check the offline overview and requests for missing detail online.                            |
| 5    | Join trip and map status       | Save as planner and viewer. Read each included file through [AttachmentService](../../../../src/domains/booking/services/AttachmentService.ts). Remove one file. Check the warning and both timestamps. |
| 6    | Handle updates and removal     | Change a time, then move a stop outside coverage. Only the move needs new tiles. Stop a share. Remove only that viewer copy and its map.                                                                |
| 7    | Test real phones               | On an iPhone Home Screen app and Android Chrome, save once. Close the app, enable flight mode and restart. Open all seven days, bookings and a sample attachment. Check labels, times and map detail.   |

## Decisions for the owner

- **Size before the tap.** Accept a labelled estimate and the 50 MB ceiling for the beta. Exact advance sizes would favour a fixed catalogue of regional packs.
- **Large trips.** Offer a smaller area or separate saves that the traveller starts. If every trip must fit one tap, seek different terms before release.
- **After the trip.** Ask before removing the map. Keep it until the traveller agrees.
