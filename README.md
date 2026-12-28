# Tabiki

![Lint](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-lint.yml/badge.svg?branch=main)
![Type Check](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-type-check.yml/badge.svg?branch=main)
![Unit Tests](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-unit.yml/badge.svg?branch=main)
![BDD Tests](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-bdd.yml/badge.svg?branch=main)
![E2E Tests](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-e2e.yml/badge.svg?branch=main)
![Release](https://img.shields.io/github/v/release/Kiriketsuki/tabiki)

An offline-first trip planner for one person and their travel group. A trip is a
set of `.trkip` files: Obsidian-compatible Markdown with YAML frontmatter. Trip
data stays in the browser and needs no cloud account. The name joins _tabi_
(journey) and _ki_ (record).

> **Project stage:** before the alpha. Do not keep your only copy of a trip here
> yet, because a page reload during a save can damage the trip database. The
> [roadmap](docs/roadmap.md) lists what comes next.

---

## Implemented Features

| Domain              | What it does                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Trips**           | World-map canvas, trip pins, Field Journal filters, persisted card position, and travel-year waveform                 |
| **Itinerary**       | Map-first Plan sheet, inclusive day scaffolding, day/item CRUD, Hour/Day/Trip views, and guided first-drop assignment |
| **Interactive Map** | MapLibre map, user and POI pins, route overlays, map tools, PMTiles support, and optional street-level imagery        |
| **Bookings**        | Flight, hotel, activity, restaurant, and generic booking management with item links and attachments                   |
| **Budget & Money**  | Multi-currency plans, category allocation, exchange-rate caching, and booking cost rollups                            |
| **Import / Export** | `.trkip` folder and bundle import/export, validation, merge handling, and AI skill-package export                     |

## Planned Features

The [roadmap](docs/roadmap.md) holds the plan from the alpha to version 1.

---

## Architecture

### Tech Stack

| Layer         | Technology                        |
| ------------- | --------------------------------- |
| UI            | Vue 3 + TypeScript                |
| Build and PWA | Vite + `vite-plugin-pwa`          |
| State         | Pinia                             |
| Styling       | Tailwind CSS + Headless UI        |
| Map           | MapLibre GL JS + optional PMTiles |
| Database      | `wa-sqlite` in the browser        |
| Testing       | Vitest + Playwright + Cucumber.js |

### Domain Structure

```text
src/
  app/             — router, root shell, and settings
  domains/
    trip/          — trip CRUD and world-canvas UI
    itinerary/     — day/item planning and guided flow
    booking/       — booking management and attachments
    budget/        — plans, currencies, and cost rollups
    map/           — MapLibre, pins, POI search, and map tools
    route/         — route computation and overlays
    trip-data/     — import, export, merge, and skill packages
  lib/
    trkip-format/  — .trkip parser, serializer, and validation
  shared/
    db/            — SQLite adapter, repositories, and migrations
    stores/        — persisted preferences
```

Repository and service classes wrap data access. The app initializes the browser
database at startup and injects it into the domain stores and views.

### Database Migrations

Migrations live in `src/shared/db/migrations/` and run in sequence at startup.
The current schema version is **006**, which makes `(trip_id, day_number)` unique
for scaffolded itinerary days.

---

## Getting Started

### Prerequisites

- Node.js 22 or 24
- npm 10+

### Install and Run

```bash
npm ci
npm run dev
```

The default map uses OpenFreeMap. Create `.env.local` only when you need optional map
services:

```dotenv
# MapLibre style JSON URL or PMTiles archive URL
VITE_PMTILES_URL=

# Optional enriched POI results
VITE_FSQ_API_KEY=

# Optional street-level imagery
VITE_MAPILLARY_TOKEN=

# Optional OpenRouteService routing; the app retains offline fallbacks
VITE_ORS_API_KEY=

# Optional route server for "Leave by" on the Today screen (docs/hosting.md)
VITE_WALK_SERVER=

# Optional Overpass server for the place search, and an address for questions
VITE_PLACE_SERVER=
VITE_CONTACT=
```

Vite bundles all `VITE_*` values into client code. Do not use credentials that
must remain secret.

### Scripts

| Command                    | Description                                                 |
| -------------------------- | ----------------------------------------------------------- |
| `npm run dev`              | Start the development server                                |
| `npm run build`            | Type-check and build the production PWA                     |
| `npm run preview`          | Serve the existing production build                         |
| `npm run lint`             | Run ESLint with auto-fix                                    |
| `npm run lint:check`       | Run ESLint without changing files                           |
| `npm run format`           | Format tracked source and documentation with Prettier       |
| `npm run format:check`     | Check Prettier formatting                                   |
| `npm run type-check`       | Run `vue-tsc --noEmit`                                      |
| `npm test`                 | Run the Vitest suite                                        |
| `npm run test:e2e`         | Build, serve, and run Playwright against production preview |
| `npm run test:e2e:firefox` | The same for the main walk in Firefox                       |
| `npm run test:bdd`         | Build, serve, and run active Cucumber scenarios             |
| `npm run test:all`         | Run lint, formatting, unit, E2E, and BDD gates              |

Cucumber features are under `features/`, with step definitions under
`tests/steps/`. Scenarios tagged `@legacy` preserve superseded product intent
but the default acceptance gate excludes them. Set `BDD_TAGS` to override
the default `not @legacy` expression.

---

## Versioning

The release version is the latest Git tag, `vMajor.Minor.Patch`. No file holds
the version. `v0.8` is the alpha, `v0.9` is the beta and `v1.0` is version 1.

A maintainer runs `npx github:Kiriketsuki/kTemplate#v0.1.1 release --dry-run` on
`main` and pushes the tag that fits the stage. The `Release` workflow then makes
the GitHub release. The `package.json` version is not the release version.

---

## Documentation

```text
docs/roadmap.md          — the plan to version 1
docs/specs/
  project/               — project-wide design
  epic-N-<slug>/         — epic and feature design records
  CONVENTIONS.md         — spec naming rules
docs/trkip-format.md     — .trkip format reference
docs/trkip-format-cheatsheet.md
```

---

## License

[MIT](LICENSE)
