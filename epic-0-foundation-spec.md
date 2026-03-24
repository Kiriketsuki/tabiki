# Ralph Project Specification: Epic 0 — Foundation

## Global Goal

Establish all project scaffolding, app shell, storage layer, PWA support, CI pipeline, design system, and testing infrastructure for trKip Planner. Every subsequent epic depends on the decisions and infrastructure laid here.

## Product Overview

trKip Planner is an offline-first trip planning app targeting App Store and Play Store. It uses an AI-agnostic `.trkip` structured interchange format (Obsidian-compatible) and prioritizes local-first data ownership with optional cloud sync.

## Target Audience

Travellers who want full control over their trip data without vendor lock-in, with offline access to itineraries, bookings, budgets, and maps while abroad.

## Feature Scope

### Must-Have (MVP)

- **F0.1 Project Scaffolding**: Vue 3 + Vite + TypeScript + Pinia + TailwindCSS v4 + npm. Domain-first directory structure under `src/domains/`. [Done when: `npm run dev` serves a blank app with no errors]
- **F0.2 App Shell & Navigation**: 3-tab bottom bar (Trips, Map, Settings) + centered FAB (non-functional placeholder). Desktop sidebar at >1024px (240px, collapsible to 64px). Page transitions via Vue `<Transition>`. Safe area insets. [Done when: all 3 routes render placeholder views, tab switching animates, responsive breakpoint switches to sidebar]
- **F0.3 SQLite Storage Layer**: wa-sqlite via OPFS, `SqliteAdapter` wrapper, `BaseRepository` abstract class with `toRow()`/`fromRow()`, migration runner with `_migrations` table, COOP/COEP headers via `vite.config.ts` `server.headers`/`preview.headers`. No in-memory fallback — unsupported browsers get a full-page error. [Done when: adapter initializes, migration runner applies a test migration, BaseRepository CRUD works against a test table]
- **F0.4 PWA Setup**: `vite-plugin-pwa` with `registerType: 'prompt'`, precache app shell + fonts, web manifest, custom install prompt (key: `trkip:install-prompt-dismissed`), offline indicator banner. Self-hosted fonts via `@fontsource`. [Done when: app installs as PWA, offline indicator shows when disconnected, install prompt appears once and respects dismissal]
- **F0.5 CI/CD Integration**: `ci.yml` — lint + type-check (parallel) then unit + BDD (sequential). ESLint v9 flat config (`eslint.config.js`), Prettier, all package scripts defined. README badges. [Done when: CI passes on a PR to main with all 4 stages green]
- **F0.6 Design System**: "Cartographic Journal" theme — oklch two-layer token system (primitives + semantic), dark mode via `[data-theme="dark"]` overriding primitives only. Typography (Georgia/Source Sans 3/JetBrains Mono), spacing (4px grid), radii, shadows, texture token. Theme switching via `useThemeStore` + localStorage. [Done when: light/dark toggle works, all tokens resolve correctly in both modes, font loading verified offline]
- **F0.7 BDD/TDD Infrastructure**: Vitest (jsdom + node envs, 80% coverage threshold), Cucumber.js standalone with Playwright as step driver, custom World class. `webServer` runs `npm run build && vite preview`. [Done when: `npm run test` and `npm run test:bdd` both execute successfully with sample tests]

### Should-Have

- README badges (CI, version validation, release)
- Texture token (`--texture-bg`) with topo contour + grid pattern implementation

### Nice-to-Have

- Leather grain textures and embossing as premium theme features
- Custom theme packs as paid add-ons (JSON/CSS token overrides)

## Technical Architecture

- **Stack**: Vue 3, Vite, TypeScript, Pinia, TailwindCSS v4, wa-sqlite, Vitest, Cucumber.js, Playwright
- **Components**:
  - `src/app/` — App shell, router, root component, layouts (AppShell.vue)
  - `src/domains/{trip,itinerary,booking,budget,map}/` — domain modules (models, services, repositories, components, views)
  - `src/shared/db/` — SqliteAdapter, migration runner, BaseRepository
  - `src/shared/theme/` — design tokens, theme provider, useThemeStore
  - `src/shared/ui/` — shared UI components (FAB, install prompt, offline indicator)
  - `src/styles/tokens.css` — oklch tokens + Tailwind `@theme` block
  - `src/styles/base.css` — reset, typography, global styles
  - `features/` — Gherkin `.feature` files
  - `tests/` — unit, component, and step definitions
- **Key Integrations**: None in Epic 0 (no external APIs)

## Research Notes

- wa-sqlite OPFS requires COOP/COEP headers — configured via `vite.config.ts` `server.headers` and `preview.headers` (no extra plugin)
- Tailwind v4 uses CSS-first config via `@theme` in CSS — no `tailwind.config.ts`
- ESLint v9 flat config requires `.js` extension for native loader compatibility (not `.ts`)
- Cucumber.js TypeScript support via `tsx` loader (not ts-node — ESM compatibility)
- Dark mode: oklch(0.20 0.008 75) — warm brown, chroma 0.008 not 0.02 (avoids chocolatey look)
- Two-layer token architecture: dark mode overrides primitives, semantic tokens follow automatically — theme authors only override primitives

## Project Status

- **Overall Status**: IN_PROGRESS
- **Current Iteration**: 0
- **Last Update**: 2026-03-22 23:00
- **Task Selection Mode**: scored

## Acceptance Criteria for Exit

> These criteria are verified in a dedicated verification iteration after all tasks complete.

- [ ] `npm run dev` serves the app with no errors
- [ ] All 3 tab routes render placeholder views with animated transitions
- [ ] Desktop sidebar appears at >1024px breakpoint
- [ ] SQLite adapter initializes via OPFS and migration runner applies migrations
- [ ] BaseRepository CRUD operations work with immutable return values
- [ ] App installs as PWA and works offline (precached shell)
- [ ] Offline indicator banner appears/dismisses on connectivity change
- [ ] Light/dark theme toggle works, tokens resolve correctly in both modes
- [ ] Fonts load offline via self-hosted @fontsource packages
- [ ] `npm run test` passes with sample unit tests (80% coverage threshold configured)
- [ ] `npm run test:bdd` passes with a sample Cucumber scenario
- [ ] CI pipeline (`ci.yml`) passes all 4 stages on a PR to main
- [ ] No hardcoded secrets, all inputs validated at boundaries

## Task Matrix

| ID   | Task Description                                                               | Priority | Impact | Blocking | Risk | Score | Status  | Dependencies | Parent |
| :--- | :----------------------------------------------------------------------------- | :------- | :----- | :------- | :--- | :---- | :------ | :----------- | :----- |
| T1   | F0.1: Scaffold project (Vue 3 + Vite + TS + Pinia + Tailwind v4 + npm)         | High     | 5      | 3        | 1    | 23    | pending | None         | -      |
| T1.1 | Configure `vite.config.ts` with COOP/COEP headers and path aliases             | High     | 4      | 1        | 1    | 15    | pending | T1           | T1     |
| T1.2 | Set up `tsconfig.json` with path aliases (`@/`, `@test/`)                      | High     | 3      | 1        | 0    | 13    | pending | T1           | T1     |
| T1.3 | Configure ESLint v9 flat config (`eslint.config.js`) + Prettier                | High     | 3      | 0        | 1    | 10    | pending | T1           | T1     |
| T1.4 | Create domain-first directory structure under `src/domains/`                   | High     | 3      | 1        | 0    | 13    | pending | T1           | T1     |
| T2   | F0.7: Set up Vitest config with jsdom/node envs and 80% threshold              | High     | 5      | 2        | 1    | 21    | pending | T1           | -      |
| T2.1 | Configure Cucumber.js with tsx loader and custom World class                   | High     | 4      | 1        | 2    | 16    | pending | T2           | T2     |
| T2.2 | Configure Playwright as Cucumber step driver (Chromium, webServer)             | High     | 4      | 1        | 2    | 16    | pending | T2.1         | T2     |
| T2.3 | Write sample unit test and BDD scenario to verify infrastructure               | Med      | 3      | 0        | 1    | 10    | pending | T2.2         | T2     |
| T3   | F0.6: Implement design tokens in `tokens.css` (primitives + semantic + @theme) | High     | 5      | 2        | 1    | 21    | pending | T1           | -      |
| T3.1 | Implement dark mode primitives override in `[data-theme="dark"]`               | High     | 4      | 1        | 1    | 15    | pending | T3           | T3     |
| T3.2 | Implement typography tokens and self-host fonts via @fontsource                | Med      | 3      | 0        | 1    | 10    | pending | T3           | T3     |
| T3.3 | Implement spacing, radii, shadow tokens                                        | Med      | 3      | 0        | 0    | 9     | pending | T3           | T3     |
| T3.4 | Implement `useThemeStore` (Pinia) with localStorage persistence                | Med      | 3      | 0        | 1    | 10    | pending | T3.1         | T3     |
| T3.5 | Implement texture token (`--texture-bg`) with topo + grid pattern              | Low      | 2      | 0        | 1    | 7     | pending | T3           | T3     |
| T4   | F0.3: Implement SqliteAdapter (wa-sqlite + OPFS)                               | High     | 5      | 2        | 2    | 22    | pending | T1.1         | -      |
| T4.1 | Implement "Unsupported Browser" screen for missing OPFS                        | Med      | 3      | 0        | 1    | 10    | pending | T4           | T4     |
| T4.2 | Implement BaseRepository abstract class with CRUD + toRow/fromRow              | High     | 4      | 2        | 1    | 18    | pending | T4           | T4     |
| T4.3 | Implement migration runner with `_migrations` table and up/down                | High     | 4      | 1        | 1    | 15    | pending | T4           | T4     |
| T5   | F0.2: Implement AppShell.vue with tab bar + FAB + router-view                  | High     | 5      | 1        | 1    | 19    | pending | T3, T4       | -      |
| T5.1 | Implement Vue Router with 3 routes and placeholder views                       | High     | 4      | 1        | 0    | 14    | pending | T5           | T5     |
| T5.2 | Implement page transitions (horizontal slide, push animations)                 | Med      | 3      | 0        | 1    | 10    | pending | T5.1         | T5     |
| T5.3 | Implement responsive sidebar for desktop (>1024px)                             | Med      | 3      | 0        | 1    | 10    | pending | T5           | T5     |
| T5.4 | Add safe area insets via `env(safe-area-inset-bottom)`                         | Low      | 2      | 0        | 0    | 6     | pending | T5           | T5     |
| T6   | F0.4: Configure vite-plugin-pwa with precache and manifest                     | High     | 4      | 1        | 1    | 15    | pending | T5           | -      |
| T6.1 | Implement custom install prompt with localStorage dismissal                    | Med      | 3      | 0        | 0    | 9     | pending | T6           | T6     |
| T6.2 | Implement offline indicator banner                                             | Med      | 3      | 0        | 0    | 9     | pending | T6           | T6     |
| T7   | F0.5: Create `ci.yml` workflow (lint + type-check + unit + BDD)                | High     | 4      | 1        | 1    | 15    | pending | T2.3         | -      |
| T7.1 | Add package scripts (dev, build, lint, test, test:bdd, etc.)                   | High     | 3      | 1        | 0    | 13    | pending | T1           | T7     |
| T7.2 | Add README badges (CI, version validation, release)                            | Low      | 2      | 0        | 0    | 6     | pending | T7           | T7     |

## Technical Constraints

- oklch() color values exclusively — no hex, hsl, or rgb
- Immutable data patterns — all repository methods return new objects, never mutate input
- Parameterized SQL queries only — no string interpolation
- Offline-first — no CDN dependencies, all fonts self-hosted
- wa-sqlite only for Phase 1 — Capacitor adapter deferred to Phase 2
- Business logic never touches SQL directly — repository pattern enforced
- Tailwind v4 CSS-first config — no `tailwind.config.ts`
- ESLint v9 flat config — `eslint.config.js`, no `.eslintrc`
- BDD scenarios written before implementation (Gherkin-first)

## Known Issues

> Append-only. The agent logs problems, warnings, or concerns detected during work.

| Timestamp        | Severity | Description                                                                                                                          | Related Task |
| :--------------- | :------- | :----------------------------------------------------------------------------------------------------------------------------------- | :----------- |
| 2026-03-22 23:00 | Low      | `--texture-bg` token has no concrete CSS value yet — implementation will need to produce the topo + grid pattern inline SVG/gradient | T3.5         |
| 2026-03-22 23:00 | Info     | `.superpowers/` directory contains brainstorm mockups — decide whether to gitignore before first commit                              | T1           |

---

_Authored by: Clault KiperS 4.6_
