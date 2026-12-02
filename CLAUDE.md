# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

trKip Planner is an offline-first trip planning app targeting App Store and Play Store. AI-agnostic with `.trkip` structured interchange format (Obsidian-compatible). Full design spec: `docs/specs/project/2026-03-22-trkip-planner-design.md`.

## Specs & Documentation

All design specs live under `docs/specs/` with a flexible nested hierarchy: `project/` for project-wide, `epic-N-<slug>/` per epic, feature specs nested under their epic as `fN-M-<slug>/`, tasks optionally under features. Naming convention: `YYYY-MM-DD-<scope>-<slug>-design.md`. Full rules in `docs/specs/CONVENTIONS.md`. Never place specs in `docs/superpowers/` or the repo root.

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

The release version is the latest Git tag `vYY.Major.Minor.Patch[hotfix]` (for example, `v26.7.0.3`). No file holds it. kTemplate v0.1.1 owns the release flow (`ktemplate.json`, scheme `calver`). The bump comes from the Conventional Commit types of the squash commits since the last tag.

## Branch Strategy

```
main              ← protected, requires PR
release           ← old release branch from the previous flow, kept and unused
epic/{n}-...      ← large work units (from main)
feature/{n}-...   ← features (from epic or main)
task/{n}-...      ← tasks (from feature/epic or main)
bug/{n}-...       ← bug fixes (from main)
hotfix/{n}-...    ← emergency fixes (from main)
```

The kTemplate branch handler (`issue-branch-handler.yml`) makes the branch and a draft PR when an issue has a type label (`epic`, `feature`, `task`, `bug`, `hotfix`) and the `start` label. A new issue gets no branch until someone adds `start`. Sub-issues branch from their parent's branch.

### Issue-Branch Handler Gotchas

- Link the parent issue before you add `start`. The handler reads the parent link once.
- Repo setting "Allow GitHub Actions to create and approve pull requests" must be enabled (Settings > Actions > General > Workflow permissions).
- If PRs are missing after you add `start`, create them manually with `gh pr create --head <branch> --base main --draft`.

## Version Bump Rules

| Commit type                                   | Bump                      |
| --------------------------------------------- | ------------------------- |
| `epic`, `saga`, `type!:` or `BREAKING CHANGE` | Major +1                  |
| `feat`                                        | Minor +1, Patch → 0       |
| `hotfix`                                      | Suffix letter (a, b, ...) |
| Any other type                                | Patch +1                  |

Year rollover resets to `YY.0.0.0`.

## CI/CD Workflows

| Workflow                   | Trigger                                      |
| -------------------------- | -------------------------------------------- |
| `ci.yml`                   | PR or push to `main` (kTemplate checks)      |
| `ste-lint.yml`             | PR (kilint on the title, body and Markdown)  |
| `release.yml`              | Push of a tag `vYY.Major.Minor.Patch`        |
| `issue-branch-handler.yml` | Issue labeled `start` with a type label      |
| `ci-lint.yml`              | PR or push (ESLint and Prettier)             |
| `ci-type-check.yml`        | PR or push (`vue-tsc`)                       |
| `ci-unit.yml`              | PR or push (Vitest)                          |
| `ci-bdd.yml`               | PR or push (Cucumber.js)                     |
| `ci-e2e.yml`               | PR or push (Playwright)                      |

## Required GitHub Labels

`task`, `feature`, `bug`, `epic`, `hotfix`, `start`, `implementation`, `addition`, `fix`.

## Release Process

1. Run `npx github:Kiriketsuki/kTemplate#v0.1.1 release --dry-run` on `main`.
2. Push the tag that it prints.
3. The `Release` workflow makes the GitHub Release.
