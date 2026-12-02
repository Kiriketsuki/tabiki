# trKip Planner

![Lint](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-lint.yml/badge.svg?branch=main)
![Type Check](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-type-check.yml/badge.svg?branch=main)
![Unit Tests](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-unit.yml/badge.svg?branch=main)
![BDD Tests](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-bdd.yml/badge.svg?branch=main)
![E2E Tests](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-e2e.yml/badge.svg?branch=main)
![Release](https://img.shields.io/github/v/release/Kiriketsuki/trKip-planner)

An offline-first trip-planning PWA built around the `.trkip` interchange
format: Obsidian-compatible Markdown with YAML frontmatter. Core trip data stays
in the browser and does not require a cloud account.

> **Project stage:** alpha. The local planning flow works. Native
> Capacitor packaging, Live Trip Mode, cloud sync, sharing, and rehearsal mode
> are not yet product features.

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

- Trip Rehearsal Mode ([#164](https://github.com/Kiriketsuki/trKip-planner/issues/164))
- Live Trip Mode ([#7](https://github.com/Kiriketsuki/trKip-planner/issues/7))
- Cloud Sync & Accounts ([#8](https://github.com/Kiriketsuki/trKip-planner/issues/8))
- Sharing & Community ([#9](https://github.com/Kiriketsuki/trKip-planner/issues/9))
- Native iOS/Android packaging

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
```

Vite bundles all `VITE_*` values into client code. Do not use credentials that
must remain secret.

### Scripts

| Command                | Description                                                 |
| ---------------------- | ----------------------------------------------------------- |
| `npm run dev`          | Start the development server                                |
| `npm run build`        | Type-check and build the production PWA                     |
| `npm run preview`      | Serve the existing production build                         |
| `npm run lint`         | Run ESLint with auto-fix                                    |
| `npm run lint:check`   | Run ESLint without changing files                           |
| `npm run format`       | Format tracked source and documentation with Prettier       |
| `npm run format:check` | Check Prettier formatting                                   |
| `npm run type-check`   | Run `vue-tsc --noEmit`                                      |
| `npm test`             | Run the Vitest suite                                        |
| `npm run test:e2e`     | Build, serve, and run Playwright against production preview |
| `npm run test:bdd`     | Build, serve, and run active Cucumber scenarios             |
| `npm run test:all`     | Run lint, formatting, unit, E2E, and BDD gates              |

Cucumber features are under `features/`, with step definitions under
`tests/steps/`. Scenarios tagged `@legacy` preserve superseded product intent
but the default acceptance gate excludes them. Set `BDD_TAGS` to override
the default `not @legacy` expression.

---

## Versioning

The release version is the latest Git tag, `vYY.Major.Minor.Patch` (for
example, `v26.7.0.3`). No file holds the version. A maintainer runs
`npx github:Kiriketsuki/kTemplate#v0.1.1 release --dry-run` on `main`, then
pushes the tag that it prints. The `Release` workflow makes the GitHub release.
The bump comes from the Conventional Commit types of the squash commits since
the last tag. The highest bump wins.

| Commit type                                   | Bump                 |
| --------------------------------------------- | -------------------- |
| `epic`, `saga`, `type!:` or `BREAKING CHANGE` | Major                |
| `feat`                                        | Minor                |
| `hotfix`                                      | Suffix letter (a, b) |
| Any other type                                | Patch                |

The `package.json` version is not the release version. Nothing reads it.

---

## Roadmap

| Epic                                                                                               | Status               |
| -------------------------------------------------------------------------------------------------- | -------------------- |
| Foundation through Budget & Money (Epics 0 to 5)                                                   | Merged               |
| Full Flow Stabilization (Epic 10, [#144](https://github.com/Kiriketsuki/trKip-planner/issues/144)) | Closeout in progress |
| Trip Rehearsal Mode (Epic 5.5)                                                                     | Planned              |
| Live Trip Mode (Epic 6)                                                                            | Planned              |
| Cloud Sync & Accounts (Epic 7)                                                                     | Planned              |
| Sharing & Community (Epic 8)                                                                       | Planned              |

---

## Documentation

```text
docs/specs/
  project/               — project-wide design
  epic-N-<slug>/         — epic and feature design records
  CONVENTIONS.md         — spec naming rules
docs/trkip-format.md     — .trkip format reference
docs/trkip-format-cheatsheet.md
```

---

## License

MIT
