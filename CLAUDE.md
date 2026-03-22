# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

trKip Planner — a trip planning application with itinerary management, flight/hotel/activity tracking, budget monitoring, and sharing. **Greenfield project**: no application code exists yet. Tech stack is TBD.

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

## Version Bump Rules (automatic on merge to main)

| Branch type | Bump |
|---|---|
| `epic/*` | Major +1 |
| `feature/*` | Minor +1, Patch → 0 |
| `task/*` or `bug/*` | Patch +1 |
| `hotfix/*` | Suffix letter (a, b, ...) |

Year rollover resets to `YY.0.0.0`.

## CI/CD Workflows

| Workflow | Trigger |
|---|---|
| `version-validation.yml` | PR to `main` or `release` |
| `version-bump.yml` | PR merged to `main` |
| `manual-version-bump.yml` | Manual dispatch |
| `release.yml` | PR merged to `release` |
| `issue-branch-handler.yml` | Issue labeled |
| `deploy-docs.yml` | Changes to `docs/visual-explainer/**` on `main` |

## Required GitHub Labels

`task`, `feature`, `bug`, `epic`, `hotfix`, `implementation`, `addition`, `fix`.

## Release Process

1. Create PR from `main` → `release` (use rebase)
2. `version-validation.yml` checks format and uniqueness
3. After merge, `release.yml` creates tag `v{VERSION}` and GitHub Release
