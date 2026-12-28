# Tabiki

Tabiki is a trip planner for one person and the people who travel with them. One
person makes the plan. On each day of the trip, the phone of each person shows the
next stop with its time and its place, also without a signal.

**Open it at [tabiki.tetsuhiro.dev](https://tabiki.tetsuhiro.dev).** It runs in the
browser of a phone or a computer. You need no account, and a phone can put it on the
home screen.

| Today                                                                                                                                               | The plan of a day                                                                                                      | The same day at night                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| <img src="docs/pictures/today.webp" width="260" alt="The Today screen with the next stop at 09:30, a button that opens a map app, and a small map"> | <img src="docs/pictures/plan.webp" width="260" alt="The six stops of a day in Lisbon beside a map with their numbers"> | <img src="docs/pictures/plan-by-night.webp" width="260" alt="The same plan in dark colours, with the dinner as the next stop"> |

The pictures show a made-up trip.

## What you can do with it

- **Plan each day.** Add stops with a time, a place and a price. The list and the map
  show the same numbers.
- **Keep your bookings together.** Flights, hotels, activities, restaurants and other
  bookings hold their codes and their tickets, as a PDF or a picture.
- **See today first.** On a travel day Tabiki opens on the next stop. If the day
  changes, you skip a stop, move it or add a new one.
- **Travel without a signal.** The plan, the bookings and the tickets are on the
  phone. You can save the map of a trip too.
- **Watch the money.** Give each kind of cost a limit, and see all prices in your own
  currency.
- **Send the trip to your group.** The others open one link and see the newest plan.
  They need no account. During the beta, only a planner with an account from the owner
  of the site can make such a link.
- **Take your trips with you.** A trip is a set of text files that you can read, also
  in [Obsidian](https://obsidian.md). One tap saves a copy of everything.

## What stays on your phone

Your trips, bookings, tickets and prices are in the browser of your phone. Tabiki has
no server that stores your trips, and it has no advertisement and no tracking.

- **The link for your group is the one exception.** The phone locks a copy of the trip
  before it sends it. The key is only in the link, so the server cannot read the copy.
- **The map, the search for places and the exchange rates** come from other servers.
  They see which area you look at or what you search for, but not your trip.
- **A browser can delete its data** when the phone is full. Go to **Settings** and tap
  **Back up everything** now and then. Keep the file private.

## Where the project stands

The alpha is in use, and the beta for a travel group is near. After it come apps for
iPhone and Android from the same code. The [roadmap](docs/roadmap.md) holds the plan,
without dates.

The name joins _tabi_ (journey) and _ki_ (record).

---

## For developers

![Lint](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-lint.yml/badge.svg?branch=main)
![Type Check](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-type-check.yml/badge.svg?branch=main)
![Unit Tests](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-unit.yml/badge.svg?branch=main)
![BDD Tests](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-bdd.yml/badge.svg?branch=main)
![E2E Tests](https://github.com/Kiriketsuki/tabiki/actions/workflows/ci-e2e.yml/badge.svg?branch=main)
![Release](https://img.shields.io/github/v/release/Kiriketsuki/tabiki)

### Architecture

#### Tech Stack

| Layer           | Technology                                                                          |
| --------------- | ----------------------------------------------------------------------------------- |
| UI              | Vue 3 + TypeScript                                                                  |
| Build and PWA   | Vite + `vite-plugin-pwa`                                                            |
| State           | Pinia                                                                               |
| Styling         | Tailwind CSS + Headless UI, with the paper parts of [the look](docs/look/DESIGN.md) |
| Map             | MapLibre GL JS + OpenFreeMap, or a PMTiles file                                     |
| Database        | `wa-sqlite` in the browser, SQLite of the phone in the apps                         |
| Phone apps      | Capacitor                                                                           |
| Links to a trip | Firestore + Firebase sign-in, with the Web Crypto of the browser                    |
| Testing         | Vitest + Playwright + Cucumber.js                                                   |

#### Domain Structure

```text
src/
  app/             — router, root shell, updates and settings
  domains/
    trip/          — the trips and their map of the world
    itinerary/     — days, stops and the page of a trip
    today/         — the Today screen, quick changes and time zones
    booking/       — bookings and their tickets
    budget/        — plans, currencies and sums
    map/           — MapLibre, saved maps, places and map tools
    route/         — ways between the stops
    sharing/       — locked links for the group
    trip-data/     — import, export, merge and backup
  lib/
    trkip-format/  — .trkip parser, serializer and validation
  shared/
    db/            — SQLite adapters, repositories and migrations
    ui/            — the parts of the paper look
android/, ios/     — the shells of the phone apps
```

Repository and service classes wrap data access. The app opens the database at the
start and gives it to the stores and the views of each domain.

A trip is a set of `.trkip` files: Markdown with YAML in front. The
[format reference](docs/trkip-format.md) describes them.

#### Database Migrations

Migrations live in `src/shared/db/migrations/` and run in sequence at the start. The
current schema version is **12**. The list in `index.ts` there is the source.

---

### Getting Started

#### Prerequisites

- The unit tests support Node.js 22.x from 22.22.2, 24.x from 24.15.0, and 26 or later.
- The phone tools need Node.js 24 or later.
- npm 10+

#### Install and Run

```bash
npm ci
npm run dev
```

The default map uses OpenFreeMap. Create `.env.local` only when you need an optional
service:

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

# Firebase project for the links to a trip. Without both, the app shows no link
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_API_KEY=
```

Vite bundles all `VITE_*` values into client code. Do not use credentials that
must remain secret.

#### Scripts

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
| `npm run test:share`       | Test the links to a trip against the Firebase emulators     |
| `npm run test:bdd`         | Build, serve, and run active Cucumber scenarios             |
| `npm run test:all`         | Run lint, formatting, unit, E2E, and BDD gates              |

Cucumber features are under `features/`, with step definitions under
`tests/steps/`. Scenarios tagged `@legacy` preserve superseded product intent
but the default acceptance gate excludes them. Set `BDD_TAGS` to override
the default `not @legacy` expression.

---

### Versioning

The release version is the latest Git tag, `vMajor.Minor.Patch`. No file holds
the version. `v0.8` is the alpha, `v0.9` is the beta and `v1.0` is version 1.

A maintainer runs `npx github:Kiriketsuki/kTemplate#v0.1.1 release --dry-run` on
`main` and pushes the tag that fits the stage. The `Release` workflow then makes
the GitHub release. The `package.json` version is not the release version.

---

### Documentation

| Document                                                                          | What it holds                               |
| --------------------------------------------------------------------------------- | ------------------------------------------- |
| [Roadmap](docs/roadmap.md)                                                        | The plan to version 1                       |
| [Hosting](docs/hosting.md)                                                        | The live site, its servers and the links    |
| [Android app](docs/android-app.md), [iPhone app](docs/iphone-app.md)              | The phone apps and their checks             |
| [Phone check](docs/phone-check.md)                                                | The walk through the app on a virtual phone |
| [The look](docs/look/DESIGN.md)                                                   | Colours, type and parts of the paper look   |
| [Plain words](docs/plain-words.md)                                                | The words that the app uses                 |
| [Trip files](docs/trkip-format.md), [short form](docs/trkip-format-cheatsheet.md) | The `.trkip` format                         |
| [Specs](docs/specs/CONVENTIONS.md)                                                | The design records and their naming rules   |

---

## License

[MIT](LICENSE)
