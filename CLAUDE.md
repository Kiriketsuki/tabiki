# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

trKip Planner — an offline-first trip planning app targeting App Store and Play Store. AI-agnostic with `.trkip` structured interchange format (Obsidian-compatible). Full design spec: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md`.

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
| 6: Live Trip Mode                   | #7    | #16 | `epic/7-epic-live-trip-mode`                      |
| 7: Cloud Sync & Accounts            | #8    | #17 | `epic/8-epic-cloud-sync-accounts`                 |
| 8: Sharing & Community              | #9    | #18 | `epic/9-epic-sharing-community`                   |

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

<!-- gitnexus:start -->

# GitNexus — Code Intelligence

This project is indexed by GitNexus as **trKip-planner** (557 symbols, 1411 relationships, 33 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> If any GitNexus tool warns the index is stale, run `npx gitnexus analyze` in terminal first.

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `gitnexus_impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `gitnexus_detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `gitnexus_query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `gitnexus_context({name: "symbolName"})`.

## When Debugging

1. `gitnexus_query({query: "<error or symptom>"})` — find execution flows related to the issue
2. `gitnexus_context({name: "<suspect function>"})` — see all callers, callees, and process participation
3. `READ gitnexus://repo/trKip-planner/process/{processName}` — trace the full execution flow step by step
4. For regressions: `gitnexus_detect_changes({scope: "compare", base_ref: "main"})` — see what your branch changed

## When Refactoring

- **Renaming**: MUST use `gitnexus_rename({symbol_name: "old", new_name: "new", dry_run: true})` first. Review the preview — graph edits are safe, text_search edits need manual review. Then run with `dry_run: false`.
- **Extracting/Splitting**: MUST run `gitnexus_context({name: "target"})` to see all incoming/outgoing refs, then `gitnexus_impact({target: "target", direction: "upstream"})` to find all external callers before moving code.
- After any refactor: run `gitnexus_detect_changes({scope: "all"})` to verify only expected files changed.

## Never Do

- NEVER edit a function, class, or method without first running `gitnexus_impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `gitnexus_rename` which understands the call graph.
- NEVER commit changes without running `gitnexus_detect_changes()` to check affected scope.

## Tools Quick Reference

| Tool             | When to use                   | Command                                                                 |
| ---------------- | ----------------------------- | ----------------------------------------------------------------------- |
| `query`          | Find code by concept          | `gitnexus_query({query: "auth validation"})`                            |
| `context`        | 360-degree view of one symbol | `gitnexus_context({name: "validateUser"})`                              |
| `impact`         | Blast radius before editing   | `gitnexus_impact({target: "X", direction: "upstream"})`                 |
| `detect_changes` | Pre-commit scope check        | `gitnexus_detect_changes({scope: "staged"})`                            |
| `rename`         | Safe multi-file rename        | `gitnexus_rename({symbol_name: "old", new_name: "new", dry_run: true})` |
| `cypher`         | Custom graph queries          | `gitnexus_cypher({query: "MATCH ..."})`                                 |

## Impact Risk Levels

| Depth | Meaning                               | Action                |
| ----- | ------------------------------------- | --------------------- |
| d=1   | WILL BREAK — direct callers/importers | MUST update these     |
| d=2   | LIKELY AFFECTED — indirect deps       | Should test           |
| d=3   | MAY NEED TESTING — transitive         | Test if critical path |

## Resources

| Resource                                       | Use for                                  |
| ---------------------------------------------- | ---------------------------------------- |
| `gitnexus://repo/trKip-planner/context`        | Codebase overview, check index freshness |
| `gitnexus://repo/trKip-planner/clusters`       | All functional areas                     |
| `gitnexus://repo/trKip-planner/processes`      | All execution flows                      |
| `gitnexus://repo/trKip-planner/process/{name}` | Step-by-step execution trace             |

## Self-Check Before Finishing

Before completing any code modification task, verify:

1. `gitnexus_impact` was run for all modified symbols
2. No HIGH/CRITICAL risk warnings were ignored
3. `gitnexus_detect_changes()` confirms changes match expected scope
4. All d=1 (WILL BREAK) dependents were updated

## Keeping the Index Fresh

After committing code changes, the GitNexus index becomes stale. Re-run analyze to update it:

```bash
npx gitnexus analyze
```

If the index previously included embeddings, preserve them by adding `--embeddings`:

```bash
npx gitnexus analyze --embeddings
```

To check whether embeddings exist, inspect `.gitnexus/meta.json` — the `stats.embeddings` field shows the count (0 means no embeddings). **Running analyze without `--embeddings` will delete any previously generated embeddings.**

> Claude Code users: A PostToolUse hook handles this automatically after `git commit` and `git merge`.

## CLI

| Task                                         | Read this skill file                                        |
| -------------------------------------------- | ----------------------------------------------------------- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md`       |
| Blast radius / "What breaks if I change X?"  | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?"             | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md`       |
| Rename / extract / split / refactor          | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md`     |
| Tools, resources, schema reference           | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md`           |
| Index, status, clean, wiki CLI commands      | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md`             |

<!-- gitnexus:end -->
