# trKip Planner

![Lint](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-lint.yml/badge.svg?branch=main)
![Type Check](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-type-check.yml/badge.svg?branch=main)
![Unit Tests](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-unit.yml/badge.svg?branch=main)
![BDD Tests](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci-bdd.yml/badge.svg?branch=main)
![Version](https://img.shields.io/badge/version-26.6.0.4-blue)

An offline-first trip planning app targeting iOS and Android. Built around the `.trkip` interchange format — Obsidian-compatible markdown with YAML frontmatter. AI-agnostic: no cloud account required, your data stays local.

---

## Features

| Domain | What it does |
|--------|-------------|
| **Itinerary** | Day-by-day planning with time slots, multi-city support, drag-and-drop reordering |
| **Interactive Map** | Embedded MapLibre map with route overlays and location pins per item |
| **Bookings** | Flight, hotel, activity, and restaurant booking management with reference tracking |
| **Budget & Money** | Multi-currency budget plans, per-category allocation, exchange-rate caching, booking cost rollups |
| **Live Trip Mode** | Active-trip dashboard with GPS position, next-item countdown, and offline outbox for mutations |
| **Import / Export** | `.trkip` file import/export, Obsidian-compatible, per-day files or single bundle |
| **Sharing** | Shareable trip links, PDF export _(Epic 8 — planned)_ |

---

## Architecture

### Tech Stack

| Layer | Technology |
|-------|-----------|
| UI Framework | Vue 3 + TypeScript |
| Build | Vite |
| State | Pinia |
| Styling | TailwindCSS + Headless UI |
| Map | MapLibre GL JS + PMTiles |
| Database | wa-sqlite (browser) / @capacitor-community/sqlite (native) |
| Testing | Vitest (unit) + Playwright (e2e) + Cucumber.js (BDD) |
| Mobile | Capacitor (iOS / Android) |

### Domain Structure

```
src/
  domains/
    trip/          — trip CRUD, TripRepository, viewport store
    itinerary/     — day/item management, ItemRepository
    booking/       — flight/hotel/activity bookings, BookingRepository
    budget/        — BudgetPlan, CurrencyService, ExchangeRateCache
    map/           — MapLibre integration, route layer
  lib/
    trkip-format/  — .trkip parser, serialiser, type definitions
  shared/
    db/            — SQLite connection, BaseRepository, migrations
    stores/        — preferences store
  app/             — router, App.vue, root layout
```

Business logic never touches SQL directly — all data access goes through Repository classes. Immutable data patterns throughout.

### Database Migrations

Migrations live in `src/shared/db/migrations/` and run in sequence on app start. Current schema version: **005** (budget tables).

---

## Epic Roadmap

| # | Epic | Status | Branch | PR |
|---|------|--------|--------|----|
| 0 | Foundation | ✅ Merged | `epic/1-epic-foundation` | #10 |
| 1 | Data Model & Structured Language | ✅ Merged | `epic/2-epic-trip-data-model-structured-language` | #11 |
| 2 | Itinerary Planner | ✅ Merged | `epic/3-epic-itinerary-planner` | #12 |
| 3 | Interactive Map | ✅ Merged | `epic/4-epic-interactive-map` | #13 |
| 4 | Booking Management | ✅ Merged | `epic/5-epic-booking-management` | #14 |
| 5 | Budget & Money | ✅ Merged | `epic/6-epic-budget-money` | #15 |
| 6 | Live Trip Mode | 🚧 In progress | `epic/7-epic-live-trip-mode` | #16 |
| 7 | Cloud Sync & Accounts | 📋 Planned | `epic/8-epic-cloud-sync-accounts` | #17 |
| 8 | Sharing & Community | 📋 Planned | `epic/9-epic-sharing-community` | #18 |

---

## Getting Started

### Prerequisites

- Node.js 20+
- npm 10+

### Install & run

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Type-check + production build |
| `npm run lint` | ESLint with auto-fix |
| `npm run lint:check` | ESLint check only |
| `npm run type-check` | vue-tsc type check |
| `npm run test` | Vitest unit tests |
| `npm run test:bdd` | Cucumber.js BDD tests |
| `npm run test:all` | Lint + unit + BDD |

### Testing

Unit tests: `tests/unit/`. BDD feature files: `features/` with step definitions in `tests/steps/`.

---

## Versioning

Year-prefixed semver: `YY.Major.Minor.Patch[hotfix]` (e.g. `26.1.0.0`). The `VERSION` file at repo root is the source of truth. CI auto-bumps on PR merge:

| Branch type | Bump |
|------------|------|
| `epic/*` | Major |
| `feature/*` | Minor, Patch → 0 |
| `task/*` / `bug/*` | Patch |
| `hotfix/*` | Suffix letter |

---

## Documentation

```
docs/specs/
  project/               — project-wide design
  epic-N-<slug>/         — per-epic specs
    fN-M-<slug>/         — feature specs (nested under their epic)
  CONVENTIONS.md         — spec naming rules
docs/trkip-format.md     — .trkip format reference
docs/trkip-format-cheatsheet.md
```

---

## License

MIT
