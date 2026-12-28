# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Tabiki is an offline-first trip planner for one person and their travel group. It runs as a web app now and becomes an app for iPhone and Android in version 1. Trips use the `.trkip` file format (Obsidian-compatible). Full design spec: `docs/specs/project/2026-03-22-trkip-planner-design.md`.

## Specs & Documentation

All design specs live under `docs/specs/` with a flexible nested hierarchy: `project/` for project-wide, `epic-N-<slug>/` per epic, feature specs nested under their epic as `fN-M-<slug>/`, tasks optionally under features. Naming convention: `YYYY-MM-DD-<scope>-<slug>-design.md`. Full rules in `docs/specs/CONVENTIONS.md`. Never place specs in `docs/superpowers/` or the repo root.

## Tech Stack

Vue 3 + Vite + TypeScript, Pinia, TailwindCSS + Headless UI, MapLibre GL JS, wa-sqlite / @capacitor-community/sqlite, Vitest + Playwright + Cucumber.js (BDD). Domain-first folder structure under `src/domains/`.

## Development Methodology

BDD + TDD. Write Gherkin `.feature` files first, then red-green-refactor. Domain-first folder structure (`src/domains/{trip,itinerary,booking,budget,map}/`). Offline-first with repository pattern (business logic never touches SQL directly). Immutable data patterns.

## Private Data

This repository is public. Never commit a real trip. Booking codes, names, dates of travel and hotel orders stay out of code, tests, issues, pull requests and screenshots. Use the made-up trip in `tests/fixtures/portugal-sample/`.

## Roadmap

`docs/roadmap.md` holds the approved plan. Each stage is one GitHub milestone: `v0.8.0` alpha, `v0.9.0` beta and `v1.0.0` version 1. In commit messages, `old-146` means issue or pull request 146 of the private archive.

## Versioning

The release version is the latest Git tag `vMajor.Minor.Patch`. No file holds it. kTemplate v0.1.1 owns the release flow (`ktemplate.json`, scheme `semver`).

## Branch Strategy

```
main              ← protected, requires PR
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

## CI/CD Workflows

| Workflow                   | Trigger                                      |
| -------------------------- | -------------------------------------------- |
| `ci.yml`                   | PR or push to `main` (kTemplate checks)      |
| `ste-lint.yml`             | PR (kilint on the title, body and Markdown)  |
| `release.yml`              | Push of a tag `vMajor.Minor.Patch`           |
| `issue-branch-handler.yml` | Issue labeled `start` with a type label      |
| `publish.yml`              | Push to `main` (Firebase, `docs/hosting.md`) |
| `ci-lint.yml`              | PR or push (ESLint and Prettier)             |
| `ci-type-check.yml`        | PR or push (`vue-tsc`)                       |
| `ci-unit.yml`              | PR or push (Vitest)                          |
| `ci-bdd.yml`               | Ready PR or push (Cucumber.js)               |
| `ci-e2e.yml`               | Ready PR or push (Playwright)                |
| `nightly-firefox.yml`      | Each night (complete Playwright suite in Firefox) |
| `webkit.yml`               | Each night, or by hand for a branch (Playwright in WebKit) |
| `phone-check.yml`          | By hand (`docs/phone-check.md`)              |
| `android-app.yml`          | By hand, or PR to the shell (`docs/android-app.md`) |
| `test-app.yml` | By hand on `main` (signs "Tabiki Test", `docs/android-app.md`) |
| `iphone-app.yml`           | By hand, or PR to the shell (`docs/iphone-app.md`)  |

A push to a draft pull request starts no browser test. Run `gh pr ready <number>` to start them. Then wait for `Playwright` and `Cucumber + Playwright`, because GitHub counts a skipped check as passed.

## Required GitHub Labels

`task`, `feature`, `bug`, `epic`, `hotfix`, `start`, `implementation`, `addition`, `fix`.

## Release Process

1. Run `npx github:Kiriketsuki/kTemplate#v0.1.1 release --dry-run` on `main`.
2. Push the tag that fits the stage. The dry run prints a proposal.
3. The `Release` workflow makes the GitHub Release.
