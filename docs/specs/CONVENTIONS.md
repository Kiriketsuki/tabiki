# Spec File Conventions

All design specs live under `docs/specs/`. The hierarchy is flexible — nest specs as deep as makes sense for the work.

## Directory Structure

```
docs/specs/
  CONVENTIONS.md          ← this file
  project/                ← project-wide design (architecture, overall vision)
  epic-N-<slug>/          ← one folder per epic
    <epic-spec>.md
    fN-M-<slug>/          ← feature specs nested under their parent epic
      <feature-spec>.md
      tN-<slug>/          ← task specs nested under their parent feature (optional)
        <task-spec>.md
```

The hierarchy is intentionally flexible — you can skip levels or add them as needed. A feature without sub-tasks doesn't need a `tN/` subfolder. A task can sit directly under an epic if there is no parent feature.

## Naming Format

```
YYYY-MM-DD-<scope>-<slug>-design.md
```

| Level   | Scope format      | Example filename                             |
| ------- | ----------------- | -------------------------------------------- |
| Project | _(omit scope)_    | `2026-03-22-trkip-planner-design.md`         |
| Epic    | `epic-N`          | `2026-04-12-epic-6-live-trip-mode-design.md` |
| Feature | `fN-M`            | `2026-03-24-f1-1-trkip-format-design.md`     |
| Task    | `fN-M-tK` or `tK` | `2026-04-15-f6-1-t1-gps-polling-design.md`   |

## Naming Parts

| Part         | Rule                                            |
| ------------ | ----------------------------------------------- |
| `YYYY-MM-DD` | Date the spec was authored (not the merge date) |
| Scope        | Level-specific format above                     |
| `<slug>`     | kebab-case description of the subject           |
| `-design.md` | Fixed suffix — always present                   |

## Rules

- One spec per epic/feature/task — update in place rather than creating duplicates.
- Epic numbers (`N`) follow the design doc numbering, which is +1 from branch/issue numbers (see CLAUDE.md).
- Feature numbers (`fN-M`) use the spec's own numbering (e.g. F1.1, F2.3).
- Never place specs in `docs/superpowers/`, the repo root, or any other location.
