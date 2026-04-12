# trKip Planner -- Project Design & Epic Decomposition

## Context

trKip Planner is a greenfield trip planning application targeting App Store and Play Store release. The project addresses three core pain points with existing trip planning tools: **fragmentation** (no single app ties flights, hotels, activities, and budget together), **bad collaboration** (group trip planning is painful), and **no real budget control** (no real-time multi-currency tracking). The key differentiator is an **AI-agnostic architecture** with a structured interchange format (`.trkip`) -- the app is the beautiful UI, external AI agents speak its language.

## Vision

- **Full product** for iOS and Android app stores
- **Offline-first** with SQLite local storage; optional paid cloud sync
- **Privacy-first** -- user data stays on-device by default
- **AI-friendly, not AI-dependent** -- structured `.trkip` format enables any AI agent to plan itineraries
- **Obsidian-compatible** interchange format (markdown + frontmatter based)
- **Map-centric** experience with Google-free stack (MapLibre, OSM, Mapillary, OpenRouteService)

## Tech Stack

```
Frontend:  Vue 3 + Vite + TypeScript
State:     Pinia
UI:        TailwindCSS + Headless UI
Maps:      MapLibre GL JS (OSM tiles)
Routing:   OpenRouteService
Street:    Mapillary (Google-free street view)
POI:       Foursquare / OpenTripMap
Storage:   wa-sqlite (web) / @capacitor-community/sqlite (native)
Testing:   Vitest + Playwright + Cucumber.js (BDD)
PWA:       vite-plugin-pwa
Currency:  Bundled/cached exchange rates (offline-friendly)
```

**Path to native:**

1. Phase 1: Vue 3 PWA (mobile-friendly responsive web app)
2. Phase 2: Capacitor wrap for App Store / Play Store
3. Phase 3: Evaluate native rewrite if wrapping is insufficient

## Development Methodology

- **Domain-first folder structure** -- organize by feature/domain, not technical layer
- **BDD** -- Gherkin `.feature` files drive acceptance tests (Given/When/Then)
- **TDD** -- red-green-refactor for all domain logic and components
- **Flow per feature**: Feature spec (Gherkin) -> failing acceptance test -> TDD domain logic -> TDD components -> acceptance test passes

## Architecture Principles

- **Offline-first**: SQLite is the primary data store. The app works fully offline from day one. Cloud sync is an optional paid addition.
- **Immutable data patterns**: Never mutate state in place; always produce new objects.
- **Domain-first organization**: `src/domains/{trip,itinerary,booking,budget,map}/` each owning models, services, and repositories.
- **Repository pattern**: Business logic never touches SQL directly.
- **Extensibility**: Architecture supports future paid addons and community features.

---

## Epic Decomposition

### Epic 0: Foundation

> Project scaffolding, app shell, storage, testing infrastructure, CI integration

| ID   | Feature                | Description                                                                                                                                                                                                                     |
| ---- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F0.1 | Project scaffolding    | Vue 3 + Vite + TypeScript + Pinia + TailwindCSS setup                                                                                                                                                                           |
| F0.2 | App shell & navigation | Mobile-first layout, bottom tab bar, Vue Router, page transitions                                                                                                                                                               |
| F0.3 | SQLite storage layer   | wa-sqlite integration, migration _infrastructure_ (engine, runner, version tracking), repository base classes, offline-first architecture. Schema content deferred to F1.2 -- this feature covers the plumbing, not the tables. |
| F0.4 | PWA setup              | Service worker, web app manifest, offline caching strategy, install prompt                                                                                                                                                      |
| F0.5 | CI/CD integration      | ESLint + Prettier, Vitest in CI, Playwright in CI, connect to existing version workflows                                                                                                                                        |
| F0.6 | Design system          | Color tokens, typography scale, spacing system, dark mode support                                                                                                                                                               |
| F0.7 | BDD/TDD infrastructure | Vitest config, Playwright setup, Cucumber.js/Gherkin tooling, feature file conventions, domain-first test organization                                                                                                          |

---

### Epic 1: Trip Data Model & Structured Language

> The `.trkip` interchange format and core data schema -- the spine everything builds on

| ID   | Feature                | Description                                                                                                                                                                                                                                        |
| ---- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1.1 | Format specification   | Define the `.trkip` interchange format (markdown + YAML frontmatter based)                                                                                                                                                                         |
| F1.2 | Core SQLite schema     | Trips, days, items, locations, categories, bookings tables + migration scripts                                                                                                                                                                     |
| F1.3 | Import engine          | Parse `.trkip` files and write through domain repositories (not raw SQL) with validation and error reporting. Depends on F0.3 repository pattern.                                                                                                  |
| F1.4 | Export engine          | Read through domain repositories and serialize to `.trkip` files. Depends on F0.3 repository pattern.                                                                                                                                              |
| F1.5 | Obsidian compatibility | A `.trkip` file opens in Obsidian without errors, frontmatter renders as note properties, wikilinks between day files resolve within a trip folder. Each trip is a folder; each day is a file. Tags and dataview fields supported.                 |
| F1.6 | Format documentation   | Spec documentation so AI agents can generate valid itineraries                                                                                                                                                                                     |
| F1.7 | Validation engine      | Validate `.trkip` files against schema with friendly error messages                                                                                                                                                                                |
| F1.8 | Agent skill package    | Exportable context bundle: the `.trkip` format spec + existing trip data (dates, destinations, booked items). Scoped to data the app already has -- no user profile/preferences system required. User preferences model deferred to a future epic. |
| F1.9 | Agent import flow      | User-facing "Import from AI" UI: paste/upload AI-generated `.trkip`, validate, preview itinerary, confirm and load                                                                                                                                 |

---

### Epic 2: Itinerary Planner

> Day-by-day trip planning interface

| ID   | Feature                  | Description                                                                                                                                                                                                                                      |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F2.1 | Trip creation & overview | Create trip, set dates, destinations, cover image, trip status                                                                                                                                                                                   |
| F2.2 | Day-by-day view          | List of days with time slots, collapsible day cards                                                                                                                                                                                              |
| F2.3 | Itinerary item CRUD      | Add/edit/delete activities, transport, stays, meals with categories                                                                                                                                                                              |
| F2.4 | Multi-city support       | Trip legs, city transitions, travel between destinations                                                                                                                                                                                         |
| F2.5 | Drag-and-drop reordering | Reorder items within a day, move items between days                                                                                                                                                                                              |
| F2.6 | Timeline view            | Visual timeline showing gaps and overlaps. Travel time between stops depends on F3.3 (OpenRouteService routing) -- initial implementation shows gaps/overlaps without travel time estimates; enriched with travel times once F3.3 is integrated. |

---

### Epic 3: Interactive Map

> Map-centric experience with Google-free stack

| ID   | Feature                       | Description                                                                                                                                                                                                                                      |
| ---- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F3.1 | MapLibre GL integration       | Base map with OSM tiles, zoom/pan, mobile gestures, responsive layout                                                                                                                                                                            |
| F3.2 | Itinerary markers             | Sync markers with itinerary items, tap for details, filter by day                                                                                                                                                                                |
| F3.3 | Route visualization           | Paths between stops via OpenRouteService, travel modes (walk/drive/transit), estimated times                                                                                                                                                     |
| F3.4 | POI discovery                 | Search nearby points of interest by category, preview details, add to itinerary                                                                                                                                                                  |
| F3.5 | Coverage heatmap              | **Planning-time** visualization: highlights areas where itinerary items are clustered vs. areas with no planned stops. Helps optimize day routes to reduce backtracking. Not a GPS-based visit tracker (that would be a Live Trip Mode concern). |
| F3.6 | Reviews integration           | Community reviews via Foursquare/OpenTripMap (Google-free)                                                                                                                                                                                       |
| F3.7 | Street-level imagery          | Mapillary integration for Google-free street-level browsing                                                                                                                                                                                      |
| F3.8 | Map data in structured format | Location/route data included in `.trkip` interchange format for AI consumption                                                                                                                                                                   |

---

### Epic 4: Booking Management

> Attach real-world bookings to itinerary items

| ID    | Feature                  | Description                                                                                                                                                                                                                                                                     |
| ----- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F4.1  | Generic booking card     | Shared UI component across all booking types (status badge, dates, confirmation code)                                                                                                                                                                                           |
| F4.2  | Flight bookings          | Airline, flight numbers, terminals, departure/arrival times, confirmation codes                                                                                                                                                                                                 |
| F4.3  | Hotel bookings           | Property name, check-in/out dates and times, room type, address, confirmation                                                                                                                                                                                                   |
| F4.4  | Activity bookings        | Venue, time slot, ticket count, special instructions, confirmation                                                                                                                                                                                                              |
| F4.5  | Restaurant bookings      | Restaurant, reservation time, party size, dietary notes                                                                                                                                                                                                                         |
| F4.6a | Document attachment      | Attach PDFs, screenshots, confirmation emails to any booking type. Stored locally in SQLite blob or filesystem.                                                                                                                                                                 |
| F4.6b | Menu/price photo capture | Photo capture of menus and price lists for ANY booking type (restaurants, PC bangs, activities, hotels -- anything with a menu or price list). Separate from document attachment: different UI flow (camera-first), potential future OCR integration for F5.6 expense tracking. |

---

### Epic 5: Budget & Money

> Budget planning, cost tracking, multi-currency support

| ID   | Feature                   | Description                                                                                                                                                                                                                                                                                                                                          |
| ---- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F5.1 | Trip budget creation      | Set total budget, allocate by category (flights, hotels, food, activities, misc)                                                                                                                                                                                                                                                                     |
| F5.2 | Big-ticket estimates      | Link costs to bookings (flights, hotels), auto-sum from booking data                                                                                                                                                                                                                                                                                 |
| F5.3 | Daily spending allocation | Discretionary spending money per day and/or per category                                                                                                                                                                                                                                                                                             |
| F5.4 | Multi-currency support    | Exchange rates fetched from a free API (e.g., frankfurter.app) and cached locally. Staleness tolerance: rates up to 7 days old are acceptable. Offline fallback: display last-known rate with a "rates may be outdated" indicator. Rates cached separately from app binary (no app update needed for rate refresh). Display in user's home currency. |
| F5.5 | Budget dashboard          | Visual overview: category pie chart, remaining budget bar, daily burn rate                                                                                                                                                                                                                                                                           |
| F5.6 | Live expense tracking     | Log actual expenses during trip, receipt/menu photo capture (leverages F4.6b), running totals vs. budget. Committed for Phase 3 alongside Epic 6 (Live Trip Mode) -- architecturally adjacent to F6.4 (photo capture) and F4.6b (menu capture).                                                                                                      |

---

### Epic 6: Live Trip Mode

> Using the app during an active trip

| ID   | Feature                    | Description                                                                                                                                                                                                                          |
| ---- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F6.1 | Trip status management     | Planning / active / completed states with automatic transition logic                                                                                                                                                                 |
| F6.2 | Active trip dashboard      | Today's schedule, next item countdown, mini-map, quick-action buttons                                                                                                                                                                |
| F6.3 | On-the-fly adjustments     | Quick edit, reschedule, skip/delay items, add unplanned stops                                                                                                                                                                        |
| F6.4 | Photo capture & attachment | Attach photos to any itinerary item, auto-tag by location and timestamp                                                                                                                                                              |
| F6.5 | Location awareness         | Current position on map, distance/time to next stop, navigation link-out to native maps                                                                                                                                              |
| F6.6 | Offline resilience         | Full offline functionality via SQLite + service worker. Changes made offline are stored in a pending-changes outbox (local SQLite table). Queue is consumed by F7.6 when cloud sync is enabled; without sync, the outbox is a no-op. |

**Extensibility note:** This epic is designed to support future paid addons (AI-powered suggestions during trip, etc.). Group location sharing is scoped under Epic 8 (Sharing & Community), not here.

---

### Epic 7: Cloud Sync & Accounts

> Optional cloud service -- monetization path

| ID   | Feature                | Description                                                                                                                                                                                                               |
| ---- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F7.1 | Optional user accounts | Email/password or social login; no account required to use the app                                                                                                                                                        |
| F7.2 | Encrypted cloud sync   | End-to-end encrypted, zero-knowledge architecture                                                                                                                                                                         |
| F7.3 | Multi-device sync      | Conflict resolution strategy, seamless data across phone/tablet/web                                                                                                                                                       |
| F7.4 | Subscription model     | Free tier (local-only, full functionality) + paid sync service                                                                                                                                                            |
| F7.5 | Data sovereignty       | GDPR compliance, full data export, account deletion, data portability                                                                                                                                                     |
| F7.6 | Sync queue processor   | Consumes the pending-changes outbox created by F6.6: drain on reconnect, retry logic with backoff, ordering guarantees, queue status indicator in UI, conflict merge on drain (integrates with F7.3 conflict resolution). |

**Extensibility note:** Architecture supports future paid tiers (premium map features, AI planning credits, increased storage, etc.)

---

### Epic 8: Sharing & Community

> Social and collaborative features -- lowest priority, highest future potential

| ID   | Feature                  | Description                                                                                                                                                                                                                                                                                                                                                                                      |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F8.1 | Shareable trip links     | Read-only trip view via link, no account required to view                                                                                                                                                                                                                                                                                                                                        |
| F8.2 | PDF export               | Formatted trip itinerary for printing or offline reference                                                                                                                                                                                                                                                                                                                                       |
| F8.3 | Trip templates           | Save and share trip structures for others to use as starting points                                                                                                                                                                                                                                                                                                                              |
| F8.4 | Community reviews & tips | User-contributed reviews, tips, and photos for locations                                                                                                                                                                                                                                                                                                                                         |
| F8.5 | Collaborative editing    | Real-time or async co-editing with travel companions, role-based permissions. **Architectural constraint:** F7.2's zero-knowledge E2EE and collaborative editing are in tension. Resolution: collaborative trips use client-side CRDT merging with shared key management (keys exchanged between collaborators, server remains zero-knowledge). This must be designed alongside F7.2, not after. |

**Extensibility note:** Community ecosystem is a major future growth vector -- curated trip guides, verified local tips, partner integrations.

---

## Implementation Order

```
Phase 1 (MVP Core):
  Epic 0 (Foundation) -> Epic 1 (Data Model) -> Epic 2 (Itinerary) + Epic 3 (Map basics: F3.1-F3.3)

Phase 2 (Full Planning):
  Epic 4 (Bookings) + Epic 5 (Budget, excluding F5.6) + Epic 3 remainder (F3.4-F3.8)
  Note: Booking location fields use simplified location search in Phase 2; enriched with POI discovery once F3.4 is available.

Phase 3 (Live & Sync):
  Epic 6 (Live Trip) + F5.6 (Live expense tracking) -> Epic 7 (Cloud Sync, including F7.6 sync queue)

Phase 4 (Growth):
  Epic 8 (Sharing & Community)
```

### Parallelism Opportunities

| Phase   | Can Run in Parallel                                      | Dependency Notes                                                 |
| ------- | -------------------------------------------------------- | ---------------------------------------------------------------- |
| Phase 1 | Epic 2 and Epic 3 (F3.1) after Epic 1                    | F3.2 (markers) needs Epic 2 data; F3.1 (base map) is independent |
| Phase 2 | Epic 4, Epic 5 (F5.1/F5.3/F5.4/F5.5), Epic 3 (F3.4-F3.8) | F5.2 depends on Epic 4 bookings; rest of budget is independent   |
| Phase 3 | F5.6 parallel with Epic 6 features                       | Epic 7 waits for Epic 6's outbox (F6.6)                          |
| Phase 4 | F8.1/F8.2/F8.3 parallel                                  | F8.5 (collab) must be designed alongside F7.2 (E2EE)             |

## Verification

Each epic follows the BDD/TDD workflow:

1. Write Gherkin `.feature` files from the feature spec
2. Acceptance tests fail (RED)
3. TDD domain logic (red-green-refactor)
4. TDD Vue components
5. Acceptance tests pass (GREEN)
6. Code review via `code-reviewer` agent
7. Commit, PR, merge via issue-branch automation

---

_Authored by: Clault KiperS 4.6_
