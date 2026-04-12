# Epic 0: Foundation — Design Spec

## Overview

Epic 0 establishes the project scaffolding, app shell, storage layer, PWA support, CI pipeline, design system, and testing infrastructure for trKip Planner. This is the foundational epic — all subsequent epics depend on the decisions and infrastructure laid here.

**Branch:** `epic/1-epic-foundation`
**Issue:** #1
**PR:** #10

---

## Decisions

| Feature                | Decision                                           | Rationale                                                                          |
| ---------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------- |
| F0.1 Package manager   | npm                                                | Standard, widest compatibility                                                     |
| F0.2 Navigation        | 3 tabs (Trips, Map, Settings) + FAB                | Minimal top-level destinations; bookings/budget nested inside trips                |
| F0.3 SQLite            | wa-sqlite only, Capacitor adapter deferred         | YAGNI — Phase 1 is PWA-only; repository pattern provides the adapter seam          |
| F0.4 PWA caching       | Precache app shell only                            | Runtime caching deferred to domain owners (map tiles, exchange rates, etc.)        |
| F0.5 CI gates          | Lint + Type check + Unit + BDD must all pass       | Strict from day one; BDD is the primary acceptance criteria                        |
| F0.6a Design direction | "Cartographic Journal" — parchment + topo textures | Paper map vibes, cutesy, extensible theming via oklch tokens                       |
| F0.6b Dark mode        | Warm desaturated brown (oklch 0.20 0.008 75)       | Brown undertone without chocolate; leather textures as future enhancement          |
| F0.6c Color system     | oklch() exclusively                                | Perceptually uniform, dark mode by L-channel inversion, theme authoring by H-shift |
| F0.6d Typography       | Georgia/Palatino (display) + Source Sans 3 (body)  | Serif headings for cartographic warmth, humanist sans for readability              |
| F0.7 BDD runner        | Cucumber.js standalone + Playwright driver         | Battle-tested, clean CLI output for Claude Code auditing, separate from Vitest     |

---

## F0.1: Project Scaffolding

### Tech Stack

- Vue 3 + Vite + TypeScript
- Pinia (state management)
- TailwindCSS v4 + Headless UI (CSS-first config via `@theme` in CSS, no `tailwind.config.ts`)
- npm (package manager)

### Directory Structure

```
trKip-planner/
├── src/
│   ├── app/                        # App shell, router, root component
│   │   ├── App.vue
│   │   ├── router.ts
│   │   └── layouts/
│   │       └── AppShell.vue        # Tab bar + FAB + router-view
│   ├── domains/                    # Domain-first organization
│   │   ├── trip/
│   │   │   ├── models/
│   │   │   ├── services/
│   │   │   ├── repositories/
│   │   │   ├── components/
│   │   │   └── views/
│   │   ├── itinerary/
│   │   ├── booking/
│   │   ├── budget/
│   │   └── map/
│   ├── shared/                     # Cross-domain utilities
│   │   ├── db/                     # SQLite adapter, migration runner, base repository
│   │   ├── theme/                  # Design tokens, theme provider
│   │   └── ui/                     # Shared UI components (FAB, etc.)
│   ├── main.ts
│   └── styles/
│       ├── tokens.css              # oklch design tokens
│       └── base.css                # Reset, typography, global styles
├── features/                       # Gherkin .feature files (Cucumber)
│   └── trip/
├── tests/
│   ├── unit/                       # Vitest unit tests (mirrors src/)
│   ├── component/                  # Vitest component tests
│   └── steps/                      # Cucumber step definitions (Playwright)
│       ├── support/
│       │   ├── world.ts            # Custom World with Playwright browser
│       │   └── hooks.ts            # Before/After hooks
│       └── trip/
├── public/
│   └── manifest.json               # PWA manifest
├── index.html
├── vite.config.ts
├── # No tailwind.config.ts — Tailwind v4 uses CSS-first config via @theme in tokens.css
├── eslint.config.js
├── tsconfig.json
├── vitest.config.ts
├── cucumber.js                     # Cucumber config
├── playwright.config.ts
└── package.json
```

### Key Principles

- `src/domains/` owns all feature code — models, services, repos, components, views per domain
- `src/shared/` for cross-cutting concerns only (db, theme, shared UI)
- `features/` at root for Gherkin files (Cucumber convention)
- `tests/` mirrors `src/` structure for unit/component tests

---

## F0.2: App Shell & Navigation

### Layout

- `AppShell.vue` — persistent wrapper with bottom tab bar, FAB, and `<router-view>`
- Tab bar fixed to bottom with 3 tabs: **Trips** (default), **Map**, **Settings**
- FAB centered in tab bar — compass amber accent
- In Epic 0, FAB is rendered but **non-functional** (visual placeholder only). Quick-action menu deferred to Epic 2 when "New Trip" becomes available. Later epics add "Log Expense", "Add Booking" actions.
- When functional (Epic 2+): FAB opens a bottom sheet with scrim overlay. Dismisses on scrim tap or FAB re-tap. Slide-up animation, respects `prefers-reduced-motion`.
- `<router-view>` fills remaining space with `<Transition>` wrapper for page animations

### Routes (Epic 0 — placeholder views)

| Route       | View                       | Tab      |
| ----------- | -------------------------- | -------- |
| `/`         | TripsView (placeholder)    | Trips    |
| `/map`      | MapView (placeholder)      | Map      |
| `/settings` | SettingsView (placeholder) | Settings |

Later epics add nested routes (e.g., `/trip/:id/itinerary`) — these hide the tab bar and show back-navigation instead.

### Page Transitions

- Tab-to-tab: horizontal slide (left/right based on tab index)
- Push to detail: slide-up or slide-from-right
- CSS transitions via Vue's `<Transition>`, respects `prefers-reduced-motion`

### Responsive Behavior

- Tab bar hidden on desktop widths (>1024px), replaced by sidebar navigation
- Desktop sidebar: vertical nav with same three destinations (Trips, Map, Settings), fixed 240px width, icon + label per item. Collapsible to 64px icon-only with a toggle. FAB moves to bottom of sidebar when collapsed.
- FAB remains on all breakpoints
- Safe area insets via `env(safe-area-inset-bottom)` for notch/home indicator

---

## F0.3: SQLite Storage Layer

### Architecture

```
Business Logic (services)
    ↓ calls
Repository Interface (abstract base)
    ↓ implements
Domain Repository (e.g., TripRepository)
    ↓ uses
SqliteAdapter (wa-sqlite wrapper)
    ↓ executes
wa-sqlite (actual database)
```

### SqliteAdapter

Thin wrapper around wa-sqlite:

- `execute(sql, params)` — parameterized query, returns rows
- `executeBatch(statements)` — multiple statements in a transaction
- `getDatabase()` — db handle for migration runner only
- Initialized once at app boot, provided via Vue's `provide/inject`
- Database persisted in OPFS (Origin Private File System) for durability
- No in-memory fallback — if OPFS is unavailable, show a full-page "Unsupported Browser" screen with minimum browser versions and download links
- Required HTTP headers for OPFS + SharedArrayBuffer: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Configured in `vite.config.ts` via `server.headers` and `preview.headers` (no extra plugin needed).

### Browser Requirements

| Browser       | Minimum Version | Notes                                                                   |
| ------------- | --------------- | ----------------------------------------------------------------------- |
| Chrome / Edge | 86+             | Full OPFS support                                                       |
| Safari        | 15.2+           | OPFS via webkit prefix                                                  |
| Firefox       | 111+            | OPFS supported; private browsing mode may not support OPFS — show error |

### BaseRepository

Abstract class (not a TypeScript interface) that provides default implementations of serialization and common query patterns. Domain repositories extend it and override the table name, column mappings, and any custom query methods.

- `findAll()`, `findById(id)`, `create(entity)`, `update(entity)`, `delete(id)`
- All methods return new objects (immutable — never mutate input)
- Handles serialization/deserialization between domain models and SQL rows via overridable `toRow()` and `fromRow()` methods
- Parameterized queries only — no string interpolation

### Migration Infrastructure

- `src/shared/db/migrations/` with numbered files: `001_initial.ts`, `002_add_index.ts`
- Migration runner tracks applied versions in a `_migrations` table
- Runs automatically on app boot, applies unapplied migrations in order
- Each migration has `up()` and `down()` methods
- Schema content deferred to Epic 1 (F1.2) — Epic 0 builds the engine only

### Capacitor Adapter (Deferred)

Not built in Epic 0. The repository interface and `SqliteAdapter` abstraction provide the seam. When Phase 2 wraps with Capacitor, a `CapacitorSqliteAdapter` implementing the same interface slots in with zero changes to business logic.

---

## F0.4: PWA Setup

### vite-plugin-pwa

- `registerType: 'prompt'` — update prompt, no auto-refresh (user might be mid-edit)
- Precache: all built assets (JS, CSS, HTML, fonts)
- No runtime caching — domain-specific caching added by later epics

### Web App Manifest

- `name`: "trKip Planner"
- `short_name`: "trKip"
- `theme_color`: parchment background token value
- `background_color`: parchment background token value
- `display`: `standalone`
- `orientation`: `portrait-primary`
- Icons: placeholder set at 192x192 and 512x512 (proper branding deferred)

### Install Prompt

- Custom "Add to Home Screen" banner in `src/shared/ui/`
- Shows once on first visit, dismissable, respects `beforeinstallprompt`
- Dismissed state persisted to localStorage key `trkip:install-prompt-dismissed` — doesn't show again

### Font Loading

Fonts self-hosted via npm packages for offline-first compatibility (CDN fonts break offline):

- `@fontsource/source-sans-3` — body font
- `@fontsource/jetbrains-mono` — monospace font
- Georgia / Palatino Linotype — system fonts, no loading needed

Fonts included in the precache manifest via vite-plugin-pwa.

### Offline Indicator

- Banner at top of screen when `navigator.onLine` is false
- Message: "You're offline — all data is saved locally"
- Auto-dismisses on reconnect
- Styled with cartographic theme — parchment toast, compass amber border

---

## F0.5: CI/CD Integration

### New Workflow: `ci.yml`

Triggered on PRs to `main` and `release`. All jobs must pass to merge.

```
Stage 1 (parallel):
  - lint         → ESLint + Prettier check (~30s)
  - type-check   → vue-tsc --noEmit (~30s)

Stage 2 (sequential, needs Stage 1):
  - test-unit    → Vitest run (~1min)
  - test-bdd     → Cucumber.js + Playwright (~2-3min)
```

Implemented as separate GitHub Actions jobs with `needs:` dependencies. Stage 1 jobs run in parallel for faster feedback; Stage 2 waits for both to pass.

Runs on `ubuntu-latest` with Node LTS.

### ESLint (v9, flat config)

- `eslint.config.js` flat config format (no `.eslintrc`). Uses `.js` extension for native ESLint v9 loader compatibility — TypeScript rules are applied via `@typescript-eslint`, not a TS config file.
- `@vue/eslint-config-typescript` — Vue + TS rules
- `eslint-plugin-vue` — Vue SFC linting
- Strict: no `any`, no unused vars, no implicit returns

### Prettier

- Single quotes, no semicolons, 2-space indent, trailing commas
- `.prettierrc` at root, integrated with ESLint via `eslint-config-prettier`

### Package Scripts

| Script         | Command                                            |
| -------------- | -------------------------------------------------- |
| `dev`          | `vite`                                             |
| `build`        | `vue-tsc --noEmit && vite build`                   |
| `preview`      | `vite preview`                                     |
| `lint`         | `eslint --fix .`                                   |
| `format`       | `prettier --write .`                               |
| `format:check` | `prettier --check .`                               |
| `test`         | `vitest run`                                       |
| `test:watch`   | `vitest`                                           |
| `test:bdd`     | `cucumber-js`                                      |
| `test:all`     | `npm run lint && npm run test && npm run test:bdd` |

### README Badges

CI status, version validation, and latest version badges on the main README:

```markdown
![CI](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/ci.yml/badge.svg)
![Version](https://github.com/Kiriketsuki/trKip-planner/actions/workflows/version-validation.yml/badge.svg)
![Release](https://img.shields.io/github/v/release/Kiriketsuki/trKip-planner?label=version)
```

### Integration with Existing Workflows

- `ci.yml` is additive — no changes to existing version-validation, version-bump, release, issue-branch-handler, or deploy-docs workflows
- `ci.yml` fires on PR events; version workflows fire on merge events

---

## F0.6: Design System

### Theme: Cartographic Journal

Parchment warmth from the Cartographer's Desk direction, topographic contour textures from the Topo Journal direction, combined into a unified visual language.

### Color Tokens (oklch)

Two-layer system: primitives (raw palette) → semantic tokens (what UI references). `tokens.css` contains both the Tailwind `@theme {}` block and the two-layer CSS custom property system.

**Primitives:**

| Token             | Light                  | Purpose                                                                               |
| ----------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| `--parchment-100` | `oklch(0.98 0.01 75)`  | Brightest surface                                                                     |
| `--parchment-200` | `oklch(0.94 0.02 75)`  | Page background                                                                       |
| `--parchment-300` | `oklch(0.88 0.04 75)`  | Borders, dividers                                                                     |
| `--ink-900`       | `oklch(0.25 0.04 60)`  | Primary text                                                                          |
| `--ink-600`       | `oklch(0.55 0.05 70)`  | Secondary text                                                                        |
| `--compass`       | `oklch(0.55 0.15 55)`  | Primary accent (amber)                                                                |
| `--trail`         | `oklch(0.50 0.12 145)` | Success/nature (green)                                                                |
| `--seal`          | `oklch(0.50 0.14 25)`  | Danger/important (red)                                                                |
| `--leather`       | `oklch(0.50 0.06 55)`  | Muted decorative accent (warm brown, distinct from ink-600 by hue shift toward amber) |

**Semantic tokens:**

| Token                       | Light                  | Dark                   |
| --------------------------- | ---------------------- | ---------------------- |
| `--color-bg`                | `var(--parchment-200)` | `oklch(0.20 0.008 75)` |
| `--color-surface`           | `var(--parchment-100)` | `oklch(0.25 0.01 75)`  |
| `--color-border`            | `var(--parchment-300)` | `oklch(0.34 0.015 75)` |
| `--color-ink`               | `var(--ink-900)`       | `oklch(0.88 0.02 75)`  |
| `--color-ink-dim`           | `var(--ink-600)`       | `oklch(0.58 0.04 75)`  |
| `--color-accent-primary`    | `var(--compass)`       | `oklch(0.60 0.15 55)`  |
| `--color-accent-success`    | `var(--trail)`         | `oklch(0.55 0.12 145)` |
| `--color-accent-danger`     | `var(--seal)`          | `oklch(0.55 0.14 25)`  |
| `--color-accent-decorative` | `var(--leather)`       | `oklch(0.55 0.06 55)`  |

**Dark mode primitives:** Primitives are overridden in dark mode so semantic tokens continue to reference `var(--compass)`, `var(--trail)`, etc. without breaking the two-layer architecture. Theme authors only need to override primitives — semantic tokens follow automatically.

```css
[data-theme='dark'] {
  --parchment-100: oklch(0.25 0.01 75);
  --parchment-200: oklch(0.2 0.008 75);
  --parchment-300: oklch(0.34 0.015 75);
  --ink-900: oklch(0.88 0.02 75);
  --ink-600: oklch(0.58 0.04 75);
  --compass: oklch(0.6 0.15 55);
  --trail: oklch(0.55 0.12 145);
  --seal: oklch(0.55 0.14 25);
  --leather: oklch(0.55 0.06 55);
}
```

**Dark mode strategy:** Same hue (H:75) as light, chroma slashed (0.02→0.008) for warm desaturated brown. Accents get L bumped +0.05 for readability. Applied via `[data-theme="dark"]` selector overriding primitive tokens — semantic tokens reference primitives in both modes.

### Typography

| Token            | Value                                    |
| ---------------- | ---------------------------------------- |
| `--font-display` | `'Georgia', 'Palatino Linotype', serif`  |
| `--font-body`    | `'Source Sans 3', system-ui, sans-serif` |
| `--font-mono`    | `'JetBrains Mono', monospace`            |

Scale: `--text-xs` (0.75rem) through `--text-3xl` (1.875rem).

### Spacing

4px base grid: `--space-1` (4px) through `--space-16` (64px).

### Border Radii

`--radius-sm` (6px), `--radius-md` (10px), `--radius-lg` (14px), `--radius-full` (9999px).

### Shadows

| Token         | Light                                   | Dark                                   |
| ------------- | --------------------------------------- | -------------------------------------- |
| `--shadow-sm` | `0 1px 3px oklch(0.25 0.04 60 / 0.08)`  | `0 1px 3px oklch(0.1 0.02 60 / 0.25)`  |
| `--shadow-md` | `0 4px 12px oklch(0.25 0.04 60 / 0.12)` | `0 4px 12px oklch(0.1 0.02 60 / 0.35)` |
| `--shadow-lg` | `0 8px 24px oklch(0.25 0.04 60 / 0.16)` | `0 8px 24px oklch(0.1 0.02 60 / 0.45)` |

Dark mode shadows use higher alpha and lower lightness for visibility against dark backgrounds.

### Textures

`--texture-bg` — CSS background-image value. Default theme layers:

1. Topographic contour lines (inline SVG ellipses, low opacity)
2. Faint graph-paper grid (repeating linear gradients)

Themes override this single token to swap the entire background texture.

### Theme Switching

- `data-theme` attribute on `<html>` element
- `useThemeStore` (Pinia) manages current theme + system preference
- Respects `prefers-color-scheme` on first load, user toggle overrides
- Override persisted to localStorage
- Future paid themes: single CSS file overriding semantic tokens, no component changes

### Future Enhancements

- Leather grain textures, embossing, stitching as premium theme features
- Custom theme packs as paid add-ons — JSON/CSS token overrides only

---

## F0.7: BDD/TDD Infrastructure

### Vitest

- Environment: `jsdom` for component tests, `node` for unit tests
- Coverage: `@vitest/coverage-v8`, 80% threshold for lines/branches/functions
- Path aliases: `@/` → `src/`, `@test/` → `tests/`
- Include: `src/**/*.{test,spec}.ts`, `tests/unit/**/*.ts`, `tests/component/**/*.ts`

### Cucumber.js

- Feature files: `features/**/*.feature`
- Step definitions: `tests/steps/**/*.ts`
- TypeScript support via `ts-node/register`
- Format: `progress-bar` locally, `json:reports/cucumber.json` in CI
- Custom World class that manages Playwright browser lifecycle

### Playwright (as Cucumber step driver)

- Used by step definitions only — not a standalone test runner
- Browsers: Chromium only (add Firefox/Safari later)
- Base URL: `http://localhost:5173`
- `webServer` config runs `npm run build && vite preview` before tests (preview serves last build output, so an explicit build step is required)

### Custom World (`tests/steps/support/world.ts`)

Extends Cucumber's `World`:

- `this.browser` — Playwright browser instance
- `this.page` — current page
- `this.context` — browser context for test isolation
- Before hook: launch browser, create context, navigate to app
- After hook: screenshot on failure, close context

### Conventions

- Feature files written before implementation (BDD flow)
- Step definitions reuse across scenarios via parameterized steps
- One `.feature` file per user-facing capability
- Steps organized by domain, mirroring `features/` structure

---

## Implementation Order

```
F0.1 (scaffolding) + F0.7 (test infra)     ← everything depends on these
    ↓
F0.6 (design tokens)                        ← needed before any UI
    ↓
F0.3 (SQLite storage)                       ← independent of UI
    ↓
F0.2 (app shell)                            ← uses tokens + storage
    ↓
F0.4 (PWA)                                  ← wraps the built app
    ↓
F0.5 (CI/CD)                                ← validates everything
```

F0.1 and F0.7 can be done as a single task since scaffolding includes test config. F0.6 and F0.3 are independent of each other but both must precede F0.2.

---

_Authored by: Clault KiperS 4.6_
