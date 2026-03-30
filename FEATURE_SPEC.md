# F1.9: Import Flow & Form Builder

## Scope

Generic Import UI (sparkle icon, no AI labeling). Three-step flow + form-based .trkip builder.

## Acceptance Criteria

- Input: paste, upload .trkip/zip, drag-drop folder
- Preview: vertical timeline, expandable days with time blocks, validation banners
- Merge: dual timelines (blue=yours, purple=incoming), per-item cherry-pick, quick actions
- Form builder: wizard, live preview, export or direct import
- Cartography theming throughout

## Step 1: Input

- Tabbed: Paste / Upload Files / Drop Folder / Build from Scratch
- Paste: textarea, supports multiple files by filename headers
- Upload: file picker for .trkip files or zip
- Drop: drag-and-drop a trip folder

## Step 2: Validate & Preview

- Validation banner (green=parsed, yellow=warnings, red=errors)
- Vertical timeline of days, collapsed by default
- Expand: hour markers, colored time blocks (proportional to duration), free time as dashed blocks
- Warning items highlighted yellow

## Step 3: Merge (existing trip)

- Dual vertical timelines side-by-side
- Shared time axis on left
- Tap blocks to toggle keep/discard
- Selected glow, deselected dimmed + strikethrough
- Quick actions: Keep all yours, Take all incoming, Merge all
- Paginated per conflicting day

## Form Builder

- Step-by-step wizard: Trip details -> Add days -> Add items per day
- Fields map to frontmatter fields
- Optional notes textarea per item
- Live .trkip preview panel
- Export as files or import directly

## Architecture

```
src/domains/trip-data/components/
  ImportFlow.vue
  InputStep.vue
  PreviewTimeline.vue
  DayTimelineCard.vue
  DayTimelineExpanded.vue
  MergeView.vue
  TimeBlock.vue
  FormBuilder.vue
src/domains/trip-data/composables/use-import-flow.ts
src/domains/trip-data/composables/use-form-builder.ts
src/domains/trip-data/composables/use-merge.ts
```

## Dependencies

- F1.3 (import service)
- F1.7 (validation engine)
- F1.3 merge service

## Tasks

See `import-flow-form-builder-spec.md` § Task Breakdown for the full task table (T1–T8).

## References

- Design spec: docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md (F1.9)
