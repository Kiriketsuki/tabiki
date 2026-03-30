# Feature: Import Flow & Form Builder (F1.9)

## Overview

**User Story**: As a trip planner, I want to import .trkip files (via paste, upload, or drag-drop) and build trips from scratch via a guided form, so that I can bring in external trip data or create new trips without knowing the .trkip format.

**Problem**: The import engine (F1.3), validation engine (F1.7), and merge service exist but have no UI. Users have no way to trigger imports, preview incoming data, resolve merge conflicts, or build .trkip files visually.

**Out of Scope**:

- AI-powered import suggestions or labeling (the sparkle icon is generic, not AI-branded)
- Batch import of multiple trips at once (single trip per import flow)
- Direct editing of imported items during the Preview step (edit happens after import, in the itinerary planner)
- Cloud/remote import sources (URL fetch, Google Sheets, etc.)

---

## Success Condition

> This feature is complete when a user can import .trkip content through any of the four input methods (paste, upload, drop, form builder), preview the parsed result as a visual timeline, resolve merge conflicts with an existing trip via cherry-pick toggles, and the imported data is persisted to SQLite.

---

## Open Questions

| #   | Question                                                                                                                           | Raised By | Resolved |
| :-- | :--------------------------------------------------------------------------------------------------------------------------------- | :-------- | :------- |
| 1   | ~~Should the form builder auto-generate item IDs?~~ Auto-generate using `slugify(name)-XXXX` format (consistent with .trkip spec). | spec      | [x]      |

---

## Scope

### Must-Have

- **4-tab Input step** (Paste / Upload Files / Drop Folder / Build from Scratch): all four input methods produce a `Map<string, string>` for the import service. Acceptance: each tab successfully feeds data into Step 2.
- **Dynamic stepper**: 2 steps (Input -> Preview) by default; expands to 3 (Input -> Preview -> Merge) when `importTrip()` returns `status: 'conflict'`. Acceptance: stepper visually grows when conflict is detected, no flash of 3 steps when there is no conflict.
- **Preview timeline**: collapsed day cards (date, title, item count, cost) expanding to calendar-style proportional-height time blocks. Free-time gaps shown as collapsible dashed blocks. Validation banner (green/yellow/red). Acceptance: block heights are proportional to duration; free gaps collapse on tap; warning items highlighted yellow.
- **Merge view with 3 responsive breakpoints**: desktop side-by-side (>=768px), tablet split-spine (500-768px), phone offset-indent (<500px). Independent per-item keep/discard toggles with non-blocking overlap warnings. Quick actions: Keep yours / Take incoming / Keep both (union) / Reset. Acceptance: layout adapts at breakpoints; overlap warnings appear when two kept items share a time slot.
- **Form builder wizard**: sub-stepper inside tab 4 (Trip -> Days -> Items -> Review). Inline item-add with pop animation and glassmorphic blur on neighbors. Live .trkip preview panel always visible but blurred/desaturated until hover/tap. Review step is read-only full-trip preview. Acceptance: wizard output feeds into the same Preview -> Merge pipeline as other tabs.
- **Tiered error handling**: file-type errors (wrong extension, not a zip, empty) hard-block advancement. Content parse errors (malformed frontmatter, missing fields) are lenient — parse what works, flag failures, allow advancement with partial data. Acceptance: a .jpg upload shows a blocking error; a zip with 6 valid days and 1 malformed day shows 6 days in Preview plus an error banner for the 1 failure.

### Should-Have

- **Drag-to-reorder items** in the form builder's Items step
- **Keyboard shortcuts** for merge quick actions (Y = keep yours, I = take incoming, B = keep both)
- **Animated transitions** between stepper steps (slide left/right)

### Nice-to-Have

- **Undo/redo** in the form builder wizard
- **Template trips** in the form builder (pre-filled common trip structures)

---

## Technical Plan

**Affected Components**:

New Vue components:

```
src/domains/trip-data/components/
  ImportFlow.vue              — orchestrator, owns stepper state
  InputStep.vue               — tab container
  PasteTab.vue                — textarea with filename header parsing
  UploadTab.vue               — file picker (.trkip, .zip)
  DropTab.vue                 — drag-and-drop zone
  FormBuilderTab.vue          — sub-stepper container
  FormWizardTrip.vue          — trip details form
  FormWizardDays.vue          — day list (add/remove/reorder)
  FormWizardItems.vue         — per-day item list with inline add
  FormWizardReview.vue        — read-only full trip preview
  PreviewTimeline.vue         — validation banner + collapsed day list
  DayTimelineCard.vue         — collapsed day summary
  DayTimelineExpanded.vue     — expanded calendar-style timeline
  TimeBlock.vue               — single proportional-height item block
  FreeTimeGap.vue             — collapsible free-time dashed block
  MergeView.vue               — responsive merge orchestrator
  MergeDesktop.vue            — side-by-side dual timelines
  MergeSpine.vue              — split-spine layout (tablet)
  MergeOffset.vue             — offset-indent layout (phone)
  MergeItem.vue               — single item with keep/discard toggle
  OverlapWarning.vue          — non-blocking overlap banner
  QuickActions.vue            — keep yours / take incoming / keep both / reset
  ValidationBanner.vue        — green/yellow/red status banner
  DynamicStepper.vue          — 2-or-3 step indicator
```

New composables:

```
src/domains/trip-data/composables/
  use-import-flow.ts          — flow state machine (step, tab, phase)
  use-form-builder.ts         — wizard state, item CRUD, .trkip serialization
  use-merge.ts                — merge plan state, selection map, overlap detection
```

Existing services consumed (no changes needed):

```
src/domains/trip-data/services/import-service.ts     — importTrip(), replaceTrip()
src/domains/trip-data/services/merge-service.ts      — computeMergePlan(), applyMergePlan()
src/domains/trip-data/stores/import-store.ts         — import lifecycle phases
src/domains/trip-data/adapters/paste-adapter.ts      — paste content parsing
src/domains/trip-data/adapters/zip-adapter.ts        — zip handling
src/domains/trip-data/adapters/folder-adapter.ts     — folder reading
src/domains/trip-data/adapters/file-adapter.ts       — file I/O
src/lib/trkip-format/validator/validate.ts           — validateFolder(), ValidationResult
src/lib/trkip-format/serializer/trip-serializer.ts    — serialize Trip to .trkip
src/lib/trkip-format/serializer/day-serializer.ts     — serialize Day to .trkip
src/lib/trkip-format/serializer/folder-serializer.ts  — serialize folder structure
```

Design tokens consumed:

```
src/styles/tokens.css                                — cartographic journal theme
```

**Data Model Changes**: None. All persistence uses existing import-service -> statement-builder -> SQLite pipeline.

**API Contracts**: N/A — this is a frontend-only feature consuming existing domain services.

**Dependencies**:

- F1.1 (serializer) — form builder uses serialize() for live preview
- F1.3 (import service + merge service + adapters) — all input methods feed into importTrip()
- F1.7 (validation engine) — Preview step shows validation results

**Risks**:
| Risk | Likelihood | Mitigation |
|:-----|:-----------|:-----------|
| Calendar-style proportional blocks render too tall for 16+ hour days | Medium | Collapsible free-time gaps reduce visual height; add a max-height with scroll for extreme cases |
| Split-spine merge layout too narrow for long item names on tablets | Medium | Truncate with ellipsis; full name on tap/hover tooltip |
| Glassmorphic blur animation janky on low-end mobile devices | Low | Use `will-change: filter` and fall back to simple opacity reduction if `prefers-reduced-motion` is set |
| Form builder wizard feels like "stepper inception" inside the main stepper | Medium | Visually differentiate: main stepper = dots/line at top, wizard = compact pill stepper within the tab area |

---

## Acceptance Scenarios

```gherkin
Feature: Import Flow & Form Builder
  As a trip planner
  I want to import .trkip files or build trips visually
  So that I can bring in trip data without manual file editing

  Background:
    Given the app is open with no existing trips

  Rule: Input step accepts four methods

    Scenario: Paste valid .trkip content
      Given I am on the Import flow Input step
      And the Paste tab is selected
      When I paste valid trip and day .trkip content into the textarea
      And I click "Next"
      Then the stepper advances to Step 2 (Preview)
      And the Preview shows the parsed trip timeline

    Scenario: Upload a .trkip file
      Given I am on the Import flow Input step
      And the Upload Files tab is selected
      When I select a valid .trkip file from the file picker
      And I click "Next"
      Then the stepper advances to Step 2 (Preview)

    Scenario: Upload a zip containing .trkip files
      Given I am on the Import flow Input step
      And the Upload Files tab is selected
      When I select a valid .zip containing trip.trkip and day files
      And I click "Next"
      Then the stepper advances to Step 2 (Preview)

    Scenario: Drop a folder
      Given I am on the Import flow Input step
      And the Drop Folder tab is selected
      When I drag and drop a folder containing .trkip files
      And I click "Next"
      Then the stepper advances to Step 2 (Preview)

    Scenario: Build from scratch via form wizard
      Given I am on the Import flow Input step
      And the Build from Scratch tab is selected
      When I complete the wizard (Trip -> Days -> Items -> Review)
      And I click "Import" on the Review step
      Then the wizard output is serialized to .trkip
      And the stepper advances to Step 2 (Preview)

  Rule: Tiered error handling

    Scenario: Hard block on invalid file type
      Given I am on the Upload Files tab
      When I select a .jpg file
      Then an error message "Unsupported file type" is displayed
      And the "Next" button is disabled

    Scenario: Lenient parse with partial data
      Given I paste content for a trip with 7 day files
      And 1 day file has malformed frontmatter
      When I click "Next"
      Then the Preview shows 6 valid days
      And a red validation banner shows "1 file failed to parse"
      And the failed file is listed with its error

  Rule: Preview shows proportional timeline

    Scenario: Collapsed days expand to time blocks
      Given I am on Step 2 (Preview)
      And 3 collapsed day cards are visible
      When I tap on Day 1
      Then Day 1 expands to show calendar-style time blocks
      And block heights are proportional to item duration
      And free-time gaps appear as dashed collapsible blocks

    Scenario: Collapse free-time gaps
      Given Day 1 is expanded showing a 2-hour free gap
      When I tap the free-time gap block
      Then the gap collapses to a thin strip showing "2h free"
      And the timeline height shrinks accordingly

    Scenario: Warning items highlighted
      Given the imported data has an item with an unknown category
      When Day 1 is expanded
      Then that item's time block has a yellow highlight border

  Rule: Dynamic stepper expands on conflict

    Scenario: No conflict — 2-step flow
      Given no trip with slug "tokyo-kyoto-2026" exists
      When I complete Step 1 and advance to Preview
      Then the stepper shows 2 steps: Input (done) and Preview (active)
      And no Merge step is visible

    Scenario: Conflict detected — stepper expands to 3 steps
      Given a trip with slug "tokyo-kyoto-2026" already exists
      When I complete Step 1 and the import service detects the conflict
      Then the stepper expands to show 3 steps
      And Step 2 (Preview) shows the incoming data
      And Step 3 (Merge) becomes available after Preview

  Rule: Merge view with cherry-pick and overlap warnings

    Scenario: Desktop side-by-side merge
      Given I am on Step 3 (Merge) on a viewport >= 768px wide
      Then "Your Trip" timeline is on the left (blue)
      And "Incoming" timeline is on the right (purple)
      And conflicting days are paginated

    Scenario: Toggle item keep/discard
      Given I am on the Merge step viewing a conflicting day
      When I tap the toggle on an incoming item
      Then its state changes from "discard" to "keep" (or vice versa)
      And its visual style updates (glow for kept, dimmed+strikethrough for discarded)

    Scenario: Overlap warning when keeping both
      Given Day 1 has "Ichiran Ramen" (yours, 12:00-12:45) and "Nezu Museum" (incoming, 12:00-13:30)
      When I keep both items
      Then a yellow overlap warning appears: "12:00-12:45 overlap"
      And the warning is non-blocking (I can still proceed)

    Scenario: Keep Both quick action
      When I click "Keep both"
      Then all items from both timelines are set to "keep"
      And overlap warnings appear for any time conflicts

    Scenario: Reset quick action
      Given I have toggled several items
      When I click "Reset"
      Then all items revert to their default keep/discard state

    Scenario: Mobile offset-indent layout
      Given I am on Step 3 (Merge) on a viewport < 500px wide
      Then items are interleaved vertically
      And "yours" items have a left indent with blue border-left
      And "incoming" items have a right indent with purple border-right

  Rule: Form builder wizard

    Scenario: Inline item add with glassmorphic effect
      Given I am on the Items step of the form builder
      When I tap "+ Add item"
      Then a form expands inline with a pop animation
      And surrounding items blur with reduced saturation
      And the form has elevated shadow (glassmorphic feel)

    Scenario: Live preview panel
      Given I am filling in the form builder
      Then a .trkip preview panel is visible on the side
      And it is blurred and desaturated by default
      When I hover over the preview panel
      Then it comes into focus (blur removed, full saturation)

    Scenario: Review step shows full trip read-only
      Given I have filled in Trip details, 2 days, and 5 items
      When I advance to the Review step of the wizard
      Then I see a read-only summary of the full trip
      And I cannot add or edit items from this step
      And an "Import" button feeds the data into the Preview pipeline
```

---

## Task Breakdown

| ID   | Task                                              | Priority | Dependencies           | Status  |
| :--- | :------------------------------------------------ | :------- | :--------------------- | :------ |
| T1   | Build DynamicStepper component                    | High     | None                   | pending |
| T1.1 | Build ImportFlow orchestrator + use-import-flow   | High     | T1                     | pending |
| T2   | Build InputStep tab container                     | High     | T1.1                   | pending |
| T2.1 | Build PasteTab (textarea + filename headers)      | High     | T2                     | pending |
| T2.2 | Build UploadTab (file picker + validation)        | High     | T2                     | pending |
| T2.3 | Build DropTab (drag-and-drop zone)                | High     | T2                     | pending |
| T3   | Build ValidationBanner component                  | High     | None                   | pending |
| T3.1 | Build DayTimelineCard (collapsed)                 | High     | T3                     | pending |
| T3.2 | Build TimeBlock + FreeTimeGap                     | High     | None                   | pending |
| T3.3 | Build DayTimelineExpanded (proportional layout)   | High     | T3.1, T3.2             | pending |
| T3.4 | Build PreviewTimeline (banner + day list)         | High     | T3, T3.1, T3.3         | pending |
| T4   | Build MergeItem + OverlapWarning                  | High     | None                   | pending |
| T4.1 | Build MergeDesktop (side-by-side)                 | High     | T4                     | pending |
| T4.2 | Build MergeSpine (tablet split)                   | High     | T4                     | pending |
| T4.3 | Build MergeOffset (phone indent)                  | High     | T4                     | pending |
| T4.4 | Build QuickActions                                | High     | T4                     | pending |
| T4.5 | Build MergeView (responsive orchestrator)         | High     | T4.1, T4.2, T4.3, T4.4 | pending |
| T4.6 | Build use-merge composable                        | High     | T4.5                   | pending |
| T5   | Build FormWizardTrip                              | High     | None                   | pending |
| T5.1 | Build FormWizardDays                              | High     | T5                     | pending |
| T5.2 | Build FormWizardItems (inline add + glassmorphic) | High     | T5.1                   | pending |
| T5.3 | Build FormWizardReview (read-only preview)        | High     | T5.2                   | pending |
| T5.4 | Build FormBuilderTab + use-form-builder           | High     | T5, T5.1, T5.2, T5.3   | pending |
| T5.5 | Build live .trkip preview panel (blurred)         | Med      | T5.4                   | pending |
| T6   | Integration: wire all steps into ImportFlow       | High     | T2, T3.4, T4.5, T5.4   | pending |
| T7   | Write Vitest unit tests for composables           | High     | T1.1, T4.6, T5.4       | pending |
| T8   | Write Playwright E2E tests for import flow        | Med      | T6                     | pending |

---

## Exit Criteria

- [ ] All Must-Have acceptance scenarios pass in CI
- [ ] No regressions on existing import/export/merge services
- [ ] All 3 responsive merge breakpoints render correctly (768px+, 500-768px, <500px)
- [ ] Form builder wizard output round-trips through import service without errors
- [ ] Calendar-style timeline renders proportional block heights accurately
- [ ] Tiered error handling: .jpg upload blocked, partial parse proceeds with warnings
- [ ] Glassmorphic item-add animation respects prefers-reduced-motion

---

## References

- Design spec: `docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md` (F1.9 section)
- Visual explainer: `docs/visual-explainer/f1-9-import-flow-form-builder.html`
- Existing FEATURE_SPEC.md (lightweight precursor)
- PR #114: `feat: F1.9: Import Flow & Form Builder`
- Issue #112

---

_Authored by: Clault KiperS 4.6_
