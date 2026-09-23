# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

trKip Planner — an offline-first trip planning app targeting App Store and Play Store. AI-agnostic with `.trkip` structured interchange format (Obsidian-compatible). Full design spec: `docs/specs/project/2026-03-22-trkip-planner-design.md`.

## Specs & Documentation

All design specs live under `docs/specs/` with a flexible nested hierarchy: `project/` for project-wide, `epic-N-<slug>/` per epic, feature specs nested under their epic as `fN-M-<slug>/`, tasks optionally under features. Naming convention: `YYYY-MM-DD-<scope>-<slug>-design.md` — full rules in `docs/specs/CONVENTIONS.md`. Never place specs in `docs/superpowers/` or the repo root.

## Tech Stack

Vue 3 + Vite + TypeScript, Pinia, TailwindCSS + Headless UI, MapLibre GL JS, wa-sqlite / @capacitor-community/sqlite, Vitest + Playwright + Cucumber.js (BDD). Domain-first folder structure under `src/domains/`.

## Development Methodology

BDD + TDD. Write Gherkin `.feature` files first, then red-green-refactor. Domain-first folder structure (`src/domains/{trip,itinerary,booking,budget,map}/`). Offline-first with repository pattern (business logic never touches SQL directly). Immutable data patterns.

## Active Epics

| Epic                                | Issue | PR  | Branch                                            |
| ----------------------------------- | ----- | --- | ------------------------------------------------- |
| 0: Foundation                       | #1    | #10 | `epic/1-epic-foundation`                          |
| 1: Data Model & Structured Language | #2    | #11 | `epic/2-epic-trip-data-model-structured-language` |
| 2: Itinerary Planner                | #3    | #12 | `epic/3-epic-itinerary-planner`                   |
| 3: Interactive Map                  | #4    | #13 | `epic/4-epic-interactive-map`                     |
| 4: Booking Management               | #5    | #14 | `epic/5-epic-booking-management`                  |
| 5: Budget & Money                   | #6    | #15 | `epic/6-epic-budget-money`                        |
| 6: Live Trip Mode                   | #7    | #140 | `epic/7-epic-live-trip-mode`                    |
| 7: Cloud Sync & Accounts            | #8    | #141 | `epic/8-epic-cloud-sync-accounts`               |
| 8: Sharing & Community              | #9    | #142 | `epic/9-epic-sharing-community`                 |
| 9: Full Flow Stabilization          | #144  | #146 | `epic/10-full-flow-stabilization`               |

## Versioning

Year-prefixed semver in the `VERSION` file at repo root: `YY.Major.Minor.Patch[hotfix]` (e.g., `26.0.0.0`). This is the single source of truth — CI auto-bumps it on merge.

## Branch Strategy

```
main              ← protected, requires PR + validate-version check
release           ← production releases (rebase from main)
visual-explainer  ← GitHub Pages (CI-managed, never commit directly)
epic/{n}-...      ← large work units (from main)
feature/{n}-...   ← features (from epic or main)
task/{n}-...      ← tasks (from feature/epic or main)
bug/{n}-...       ← bug fixes (from main)
hotfix/{n}-...    ← emergency fixes (from main)
```

Branches and draft PRs are auto-created by `issue-branch-handler.yml` when issues are labeled (`epic`, `feature`, `task`, `bug`, `hotfix`). Sub-issues branch from their parent's branch.

### Issue-Branch Handler Gotchas

- Workflow fires twice per issue (opened + labeled events). Only the first run creates the branch and PR.
- Repo setting "Allow GitHub Actions to create and approve pull requests" must be enabled (Settings > Actions > General > Workflow permissions).
- If PRs are missing after issue creation, create them manually with `gh pr create --head <branch> --base main --draft`.

## Version Bump Rules (automatic on merge to main)

| Branch type         | Bump                      |
| ------------------- | ------------------------- |
| `epic/*`            | Major +1                  |
| `feature/*`         | Minor +1, Patch → 0       |
| `task/*` or `bug/*` | Patch +1                  |
| `hotfix/*`          | Suffix letter (a, b, ...) |

Year rollover resets to `YY.0.0.0`.

## CI/CD Workflows

| Workflow                   | Trigger                                         |
| -------------------------- | ----------------------------------------------- |
| `version-validation.yml`   | PR to `main` or `release`                       |
| `version-bump.yml`         | PR merged to `main`                             |
| `manual-version-bump.yml`  | Manual dispatch                                 |
| `release.yml`              | PR merged to `release`                          |
| `issue-branch-handler.yml` | Issue labeled                                   |
| `deploy-docs.yml`          | Changes to `docs/visual-explainer/**` on `main` |

## Required GitHub Labels

`task`, `feature`, `bug`, `epic`, `hotfix`, `implementation`, `addition`, `fix`.

## Release Process

1. Create PR from `main` → `release` (use rebase)
2. `version-validation.yml` checks format and uniqueness
3. After merge, `release.yml` creates tag `v{VERSION}` and GitHub Release
