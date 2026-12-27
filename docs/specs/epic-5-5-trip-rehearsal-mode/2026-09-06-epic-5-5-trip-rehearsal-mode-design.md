# Feature: Trip Rehearsal Mode

## Overview

**Epic:** 5.5 — Trip Rehearsal Mode, issue old-164

**Status:** Design approved through brainstorm-grill; implementation pending.

**User Story:** As a trip planner, I want to rehearse a day on the map, diagnose schedule problems, and safely experiment with itinerary changes before applying them to my real plan.

**Problem:** A static itinerary hides overlaps, poor ordering, uncertain travel times, and missing schedule data. Animation alone does not solve this: rehearsal must explain uncertainty and let users test changes without accidentally modifying reservations or their saved plan.

**Product contract:** A schedule debugger with map playback and a persistent what-if experiment. Play never edits the experiment or real plan. Editing changes the experiment; reviewed, explicit Apply changes the real plan.

**Out of Scope:** Live Trip activation/completion, real GPS or background tracking, photo capture, cloud sync, an offline sync outbox, accounts, collaborative editing, multiple named experiments, AI advice, readiness scores, automatic schedule repair during playback, live traffic, train tracking, native packaging, full time-zone/overnight modelling, and sandbox changes to bookings, attachments, budgets, trip dates, or day creation/deletion. Do not revive the obsolete list-fallback/split-map shell. Do not redesign unrelated planning features.

---

## Success Condition

> This feature is complete when a user can rehearse a full calendar day with evidence-aware diagnostics and simulated route movement, save and recover an item-only experiment, preview delay changes, and atomically apply all reviewed changes to the current real itinerary without losing unrelated edits or booking records, with automated and real-browser acceptance gates passing.

---

## Open Questions

No unresolved product questions remain from the approved design. The implementation must verify browser storage/locking support and the next free migration number before building; unsupported platform features require the fallbacks specified below, not silent scope reductions.

### Decision record

| Area                      | Approved decision                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Purpose                   | Schedule debugger, not merely a scenic preview or early Live Trip UI                                            |
| Playback unit             | One full calendar day; previous/next activity and jump-to-time bypass empty hours                               |
| Day navigation            | Full-trip navigator; pause at day end and offer Next day; no continuous overnight simulation                    |
| Untimed items             | Exclude from playback, count and expose for scheduling in the experiment                                        |
| Unknown duration          | Playable start marker with visual fade; no invented end or feasibility verdict                                  |
| Diagnostics               | Invalid/contradictory times, overlaps, order mismatches, unmapped stops, unresolved routes, transfer shortfalls |
| Blocking                  | Keep inspection available; disable Play only when no eligible timed item exists                                 |
| Ordering                  | Chronological playback; saved order untouched; matching directional routes only                                 |
| Editing                   | Persistent sandbox; explicit review-and-apply, including midway through a session                               |
| Scope of edits            | Itinerary item fields, creation, deletion, order, and moves between existing days                               |
| Draft count               | One local draft per trip; restored paused                                                                       |
| Conflicts                 | Three-way reconciliation; merge independent edits and explicitly resolve conflicts                              |
| Booking deletion links    | Apply may remove item links, never booking records or attachments                                               |
| Route evidence            | Matching non-stale routed estimates support warnings; rough fallbacks do not establish feasibility              |
| Route fetching            | Explicit Calculate missing transfers; disclose coordinate transmission; draft-only results                      |
| Clock                     | Written local day/time; no device-zone conversion or guessed overnight arrival                                  |
| Traveller                 | Constant-distance progress along usable route geometry, clearly labelled Simulated                              |
| Automatic travel          | Depart at known previous finish; wait if early; show late arrival without speeding up                           |
| Lateness                  | Report conflict; offer a previewed Try shifting later items action; Play never mutates                          |
| Cascades                  | Consume gaps, preserve known durations, stop at booking anchors, unknown timing, or midnight                    |
| Overlaps                  | Pause at conflict onset; Inspect, Try shifting later items, or explicitly Jump to another activity              |
| Speed                     | 1× / 2× / 4× means 1 / 2 / 4 trip minutes per real second; default 4×                                           |
| Scrubbing                 | Pause and reconstruct; optional Snap to stops, default off; explicit Play to resume                             |
| Camera                    | Follow initially; gestures or explicit toggle release follow and hold camera view                               |
| Shell                     | Same mounted map, dedicated rehearsal sheet, clearly labelled Experiment editor                                 |
| After editing             | Follow edited item by default; Keep current time alternative; both remain paused                                |
| Apply scope               | All pending changes together; no partial selection/day-only Apply                                               |
| Jump presets              | 06:00, 09:00, 12:00, 18:00, plus custom time                                                                    |
| Stays                     | Background context; explicit check-in/out activities can occupy time                                            |
| Transport                 | Explicit transport owns its leg; no duplicate automatic transfer                                                |
| Save failure              | Preserve memory, truthful unsaved warning, Retry, Download backup, Share backup                                 |
| Backup                    | Recoverable package and readable change report; selectable before sharing                                       |
| Restore                   | Validate and review; no silent Apply or replacement; optional separate trip when original missing               |
| Concurrent tabs           | One draft writer; explicit takeover; reject stale writes                                                        |
| Background/reduced motion | Pause when backgrounded; return paused; discrete traveller updates and non-animated camera                      |

---

## Scope

### Must-Have

#### M1. In-trip rehearsal surface

Use a Plan / Rehearse switch inside the existing map-first trip view. Preserve the MapLibre instance across switching, editing, and returning to rehearsal. Rehearse uses the existing bottom-sheet space, not another overlapping floating panel. Show mode, draft save status, simulated time, current activity/travel/wait state, day navigator, timeline, diagnostics, and controls.

The real Plan remains distinct from the Experiment editor. Opening an issue for correction opens draft-backed editing, even if it reuses planning components. Returning to real Plan must never silently redirect writes into the draft or vice versa. Bookings and budget are read-only context in rehearsal. Rehearsal itself never changes trip status.

Acceptance: users can identify which version they are viewing/editing, and mode changes do not remount the map or lose the draft.

#### M2. Calendar-day playback

Each selected day spans 00:00 through the exclusive next midnight. Begin a fresh day paused at 00:00. A full-trip navigator selects days; Previous/Next selects eligible activity starts in chronological order. Do not silently wrap to another day. Offer Next day at the boundary, including for empty days.

Jump to time supports 06:00, 09:00, 12:00, 18:00 and a custom valid local time. Preserve ordinary gaps; do not auto-skip them. Speed controls show 1× / 2× / 4× and their actual compression, default 4×. Use elapsed monotonic time rather than timer counts. Detect crossed boundaries even when one frame advances beyond them.

Scrubbing and jumping pause playback and reconstruct the selected instant without replaying mutations. Snap to stops is an optional checkbox, default off, snapping to eligible start markers; chronological ties use saved order then stable item ID. Explicit Play is required after scrubbing, day navigation, editing, restoration, or backgrounding. Pause at midnight; do not infer next-day activity or transport continuation.

Acceptance: deterministic clock and controls, no missed conflict boundaries, and no movement of either saved plan or draft data during playback.

#### M3. Honest schedule interpretation

Normalize written day/time independently of the device time zone. A numeric projection may use UTC arithmetic as a coordinate system, but must not claim to represent a real UTC instant. Do not convert local schedules based on device settings.

Eligible playback items have a valid start and are not background stays. Untimed/invalid-start items remain inspectable in diagnostics but do not receive inferred positions. Valid explicit ends take precedence over a positive duration; report inconsistent values. Start-only items remain eligible with unknown duration. Invalid/ambiguous ends are not converted into next-day arrivals or replaced silently with default durations. A visual fade for unknown duration is presentation only: it cannot influence overlaps, waiting, departure, or transfer assessments.

Keep chronology separate from saved ordering. Flag mismatches without changing saved order. `stay` items are accommodation context; check-in/check-out participate only when represented as explicit non-background activities. Empty or wholly untimed days remain inspectable with disabled Play and an actionable explanation.

Acceptance: no 45-minute default or other fabricated scheduling evidence; multi-device time-zone differences do not alter rehearsal results.

#### M4. Deterministic diagnostics

Show affected items and reasons for invalid/contradictory timing, overlaps, ordering mismatches, missing coordinates, unresolved route legs, and estimated transfer shortfalls. Ordinary unoccupied time is neutral, not an error or wasted-time score. Unknown results say Not assessed; absence of an assessable warning is not a readiness certificate.

Activity intervals use inclusive start/exclusive end so adjacent intervals do not falsely overlap. Unknown-duration items cannot establish interval-based overlap or available transfer gaps. Booking anchors use actual booking links, not merely an item's booked flag. Issues remain visible while editing and update from the draft.

Acceptance: diagnostics are reproducible, actionable, and do not block inspection simply because the plan is incomplete.

#### M5. Evidence-aware routes and simulated traveller

Reuse a route only when its directed endpoints, locations, mode, and current sequence correspond to the draft and its evidence is non-stale. A reverse route is not interchangeable. Matching routed duration can produce Estimated transfer shortfall; never present an absolute promise of feasibility. Straight-line fallback information is rough context only and cannot clear a transfer or provide trustworthy route-following simulation.

For an unambiguous automatic leg, depart after the previous known finish, distribute estimated duration uniformly by distance along usable geometry, then wait if early. Explicit transport owns its matching leg and uses its valid scheduled interval for illustrative movement; assess route-duration disagreement separately. Do not add a duplicate automatic transfer. Ambiguous transport-to-stop association remains unassessed. A traveller must not be shown at an invented location during a gap whose timing or route cannot be resolved.

At a scheduled activity start while still travelling, show Scheduled now · still travelling and the shortfall. Keep travelling according to the selected estimate, then pause on late arrival. When activity intervals overlap, pause at the onset and show both items. Jumping to another activity is an explicit inspection discontinuity, not a performed journey or an itinerary edit. Scrubbing into unresolved ambiguity shows the conflict instead of fabricating a location.

Label the traveller Simulated. Follow the traveller initially; manual pan/zoom or the explicit follow toggle releases the camera. Follow traveller restores tracking. Reduced motion uses discrete position updates and no animated camera flight.

Acceptance: movement and warnings use declared evidence; incomplete routes do not prevent timeline-only inspection.

#### M6. Explicit draft-only route calculation

Calculate missing transfers explains which coordinates will be sent to the configured routing provider. It is user-triggered, not an automatic effect of playback, panning, or editing. Use existing provider configuration and handle missing credentials, offline state, quota errors, and partial failures without blocking rehearsal. Missing coordinates require correction rather than undisclosed automatic geocoding.

Results belong to the experiment and carry request signatures/provenance. Invalidate affected results after location, mode, or sequence edits; discard late responses whose signatures no longer match. Never call the existing plan-mutating route pipeline against draft items. Calculation must not update real item coordinates or route rows.

Acceptance: offline/failure states say Not assessed and provide retry; provider calls and draft writes cannot alter the real itinerary.

#### M7. Persistent item-only experiment

Create one baseline-backed local experiment per trip. Allow item field edits, additions, deletions, moves between existing days, and ordering changes. No sandbox editing of bookings, booking links, attachments, budgets, trip dates, or day structure. Real linkage is context; deleting an item records the proposed link removal for Apply review.

Persist baseline, draft, revisions, and route evidence. Autosave commits edits before reporting Saved. Restore offers Resume experiment or Discard and always resumes paused. Preserve the in-memory draft if storage fails; show Experiment not saved and Retry, Download backup, Share backup. Warn before navigation where supported without promising browser shutdown protection.

After an edit, Follow edited item is the default: select its new day/start and remain paused. Offer Keep current time instead. Deleted or newly untimed selections return to an explanatory day overview. Failed edits keep their input and do not resume playback. Discarding unapplied changes never reverses a successful Apply.

Acceptance: crash/reload recovery for committed edits, truthful save status, and no real-plan write through a reused editor.

#### M8. Previewed delay experiments

Try shifting later items computes a proposal, not an automatic playback side effect. Shift only as necessary, preserve known durations, consume available slack, and use matching usable transfer evidence. Stop at booking-linked anchors, unknown timing/evidence, unresolved structural ambiguity, or midnight. Report unresolved constraints instead of fabricating a complete repair.

Show affected fields and remaining warnings before confirmation. Confirm changes only the draft; cancel changes nothing. A preview becomes stale if the draft changes and must be recalculated before confirmation.

Acceptance: fixed reservations do not move silently, gaps absorb lateness, and cascades cannot cross day boundaries implicitly.

#### M9. Review, reconcile, and atomically Apply

Review every pending experiment change together. Read the latest plan and compare baseline/current/draft by stable identity. Merge independent edits; conflicts require Keep plan or Use experiment. Treat location objects and day/order changes as coherent groups; do not field-merge them into invalid entities or duplicate positions. Deletion-versus-edit and identity collisions require explicit handling. Current day removal/restructuring requires a valid destination or retaining the current plan; never create dangling references.

The review identifies item deletions and booking-link removals, explicitly stating Reservation is unchanged. Keep booking rows and attachments. Refresh current link information before Apply so newly added links are not silently removed without review.

Recheck plan and draft revisions/ownership inside the transactional write boundary. If review is stale, return to refreshed review rather than overwrite. Apply all accepted changes and advance the baseline atomically. On failure, roll back all plan mutations and retain the recoverable experiment. Apply is not available in a non-owner tab. New baseline after Apply allows further experimentation in the same session.

Acceptance: no partially applied itinerary, no lost unrelated edits, no reservation-record deletion, no stale review overwrite, and retry does not duplicate created items.

#### M10. Single-writer ownership

One tab owns draft editing; others inspect read-only. Take over editing is explicit. Maintain a persisted ownership epoch/fencing token and revision check so stale autosaves, cascade confirmations, and Apply attempts are rejected. Coordinate tabs with available browser locking/broadcast facilities, but correctness must rely on transactional fencing rather than notifications alone. Losing ownership retains unsaved in-memory work for backup instead of silently discarding it.

Acceptance: two tabs cannot overwrite each other's draft, including after crashes or delayed writes.

#### M11. Backup, report, and restore

Offer two selectable outputs: a versioned recoverable experiment package and a readable change report. Include the baseline, draft items, necessary trip/day context, and minimal linkage/anchor context needed to explain the experiment. Include usable draft route evidence with provenance if packaged; revalidate it on restore. Exclude booking attachments, provider credentials, unrelated trips, and ownership tokens. Explain that names, locations, notes, and itinerary details can be sensitive.

Use local download and the device file-share sheet where supported; email/WhatsApp availability is platform-dependent. Never send automatically or upload to a new service. Sharing cancellation is not a failed save, and sharing/download initiation is not proof of recovery. Keep unsaved warnings until actual draft persistence succeeds.

Validate backup version, structure, identity/reference consistency, and bounded resource usage before any database mutation. Treat imported notes and report text as untrusted content. Reject malformed/unsupported packages with an explanation and no partial writes.

For an existing trip, restore for review against its current state, retaining the original baseline for reconciliation. Never silently replace an existing draft. For a missing trip, offer a separately identified planning trip from included itinerary context; remap IDs/references consistently and do not manufacture booking records or attachments. Explain unavailable original booking context. Restoring never directly applies pending changes to an existing real plan.

Acceptance: exported experiments round-trip, invalid imports leave storage unchanged, and missing-trip recovery cannot overwrite another trip.

### Should-Have

No additional release requirements beyond the Must-Have scope. Optimize implementation within these boundaries rather than treating safety or recovery requirements as optional polish.

### Nice-to-Have

No additional features committed. Named alternative experiments, collaboration, itinerary scoring, and full zoned/overnight simulation require separate future designs.

---

## Technical Plan

### Architecture and interfaces

| Unit                          | Responsibility                                                                             | Inputs and outputs                                                               | Must not do                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Pure schedule engine          | Normalize chronology, derive intervals, diagnostics, conflict boundaries, simulated states | Draft items/days, anchor context, route evidence → immutable schedule projection | SQL, provider calls, invented timing, UI-owned policy            |
| Cascade planner               | Preview constrained delay shifts                                                           | Projection + selected delay → proposed item changes and unresolved constraints   | Mutate either plan, bypass booking/midnight boundaries           |
| Playback controller           | Clock, stepping, scrubbing, pauses, speed                                                  | Projection + user actions + monotonic elapsed time → simulated position/state    | Persist itinerary changes, auto-resume, skip conflict boundaries |
| Experiment service/repository | Baseline/draft persistence, ownership, revisions                                           | Draft commands → committed revision/save result                                  | Call real-plan CRUD for draft edits                              |
| Reconciliation/Apply service  | Three-way review and guarded transaction                                                   | Baseline, current, draft, choices → review or atomic result                      | Last-write-wins overwrite, partial Apply                         |
| Draft route adapter           | Explicit provider requests, signed result storage                                          | Current draft leg signatures → draft evidence/status                             | Real item geocoding updates or real route writes                 |
| Backup/report adapters        | Validate, export, restore, download/share                                                  | Versioned experiment envelope ↔ safe local artifacts                             | Credentials/attachments export, import-triggered Apply           |
| Rehearsal sheet/map adapter   | Controls, diagnostics, editor and traveller presentation                                   | View models and events                                                           | Scheduling or transaction logic                                  |

### Affected components

Proposed new modules belong under `src/domains/rehearsal/` with models, services, repositories, composables/stores, and components. The pure schedule engine should expose a narrow contract reusable by future Live Trip work without implementing that epic now.

| Existing path                                              | Planned integration                                                                                                    |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `src/domains/itinerary/views/TripDetailView.vue`           | Mode orchestration and rehearsal sheet; retain map identity; keep file-level orchestration thin                        |
| `src/domains/map/components/TripMapSurface.vue`            | Explicit rehearsal presentation inputs, traveller/follow support, correct usable-space padding                         |
| `src/domains/map/composables/use-marker-layer.ts`          | Focus/highlight input where needed; no second conflicting selection owner                                              |
| `src/domains/itinerary/components/TimelineStrip.vue`       | Reuse/refactor suitable controls and visual primitives; do not transplant obsolete floating shell                      |
| `src/domains/itinerary/components/TimelinePlaybackBar.vue` | Explicit compression labels and rehearsal actions                                                                      |
| `src/domains/itinerary/components/TimelineWaveform.vue`    | Actual scrub interactions, optional snap, unknown-duration presentation                                                |
| `src/domains/itinerary/composables/use-waveform-path.ts`   | Consume schedule truth; remove fabricated duration as diagnostic evidence                                              |
| `src/domains/itinerary/stores/trip-viewport-store.ts`      | Reuse temporal primitives carefully; nearest-start selection is not current-activity truth                             |
| `src/domains/itinerary/components/ItemModal.vue`           | Isolate reusable fields/presentation from real-plan CRUD; explicit experiment command sink                             |
| `src/domains/itinerary/composables/useItemForm.ts`         | Preserve unedited location coordinates and extensible fields when editing draft items                                  |
| `src/domains/itinerary/composables/use-item-crud.ts`       | Existing real-plan path; do not reuse as draft write target                                                            |
| `src/domains/trip/stores/trip-context-store.ts`            | Real plan remains authoritative; refresh failure after Apply must not imply write failure or trigger duplicate retries |
| `src/domains/route/stores/route-layer-store.ts`            | Read evidence carefully; existing saved-order/mutation behavior cannot drive draft calculations                        |
| `src/domains/route/services/RouteComputeService.ts`        | Extract/reuse provider computation only behind a non-plan-writing adapter                                              |
| `src/shared/db/migrations/index.ts`                        | Register additive experiment persistence migration                                                                     |
| `tests/e2e/`, `features/`, `tests/steps/`                  | Browser and active BDD acceptance coverage                                                                             |

Run named-symbol GitNexus impact before every production edit. UNKNOWN requires textual confirmation; HIGH/CRITICAL requires warning and focused review. Legacy component existence is not a requirement to reuse obsolete behavior.

### Data model changes

Migrations currently end at `006-days-unique-day-number`; allocate the next free number at implementation time, expected 007, not the stale Live Trip spec's proposed 006.

Persist one experiment per trip with a schema version, baseline plan snapshot/fingerprint, draft items, required day/trip/linkage context, draft revision, ownership epoch/token, and timestamps. Route evidence is draft-scoped with directional endpoint/mode signatures and provenance. Store baseline and draft changes transactionally; never persist playing=true as a resumable instruction.

The repository may represent versioned snapshots as validated JSON in SQLite, with separate signed route records where useful. Enforce one-draft-per-trip uniqueness and stale-write checks at storage level. Real-plan item/link writes and experiment baseline advancement share a transaction. Existing itinerary interchange fields must round-trip unchanged unless explicitly edited. This feature does not add a sync outbox.

### API contracts

No new backend or outbound sharing service. Internal contracts must provide:

- Schedule projection and `stateAt(day, time)` without side effects.
- Draft edit/autosave with expected revision and writer token.
- Delay preview/confirmation with expected draft revision.
- Review and Apply with current-plan precondition checks and explicit conflict choices.
- Draft route calculation with request signature validation.
- Versioned backup validation/restore and separate readable report generation.

Keep provider credentials outside backup and domain snapshots. Use existing routing configuration. Capability-check file sharing; local download remains the fallback. Use browser locks/broadcasting when available and storage-backed fencing for correctness.

### Risks

| Risk                                                                 | Likelihood | Mitigation                                                                                       |
| -------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| Scope mistaken for a small playback feature                          | High       | Dependency-ordered delivery; persistent experimentation/Apply are explicit workstreams           |
| Draft editor writes to real plan                                     | High       | Separate command sink and database-negative tests                                                |
| Existing waveform/nearest-start behavior fabricates certainty        | High       | Pure schedule contract, unknown-duration rendering only, adversarial timing fixtures             |
| Cached routes follow saved order rather than chronology              | High       | Match exact directional signatures; unknown when evidence does not match                         |
| Main-thread animation or overlapping panels degrade mobile usability | Medium     | Geometry assertions, lightweight traveller updates, cached schedule projections, real-browser QA |
| Concurrent edits or stale Apply lose work                            | High       | Three-way review, transaction-time checks, fenced single writer                                  |
| Storage exhaustion or crash loses draft                              | Medium     | Confirmed autosave status, retained memory, backup/report export, recovery tests                 |
| Share/import leaks sensitive data or executes untrusted content      | Medium     | Inclusion preview, no credentials/attachments, bounded validation, escaped report content        |
| Map unavailable or route provider offline                            | Medium     | Timeline/diagnostics remain usable; no false route certainty                                     |
| Applying item deletion damages bookings                              | High       | Explicit link review, preserve booking/attachment rows, transaction tests                        |
| Cross-zone/overnight data appears valid                              | High       | Written-local-time model, ambiguity warnings, midnight boundaries                                |

---

## Acceptance Scenarios

These scenarios are the active contract, not replacements for legacy itinerary contracts. Implement in new rehearsal feature files with browser steps for user-visible behavior and database/service tests for transactional invariants.

```gherkin
Feature: Trip rehearsal experiments
  As a trip planner
  I want to rehearse and safely experiment with my itinerary
  So that I can diagnose problems before updating the real plan

  Background:
    Given a locally stored trip with existing days and itinerary items
    And the map-first trip view is open

  Rule: Rehearsal shares the map but isolates edits
    Scenario: Enter and leave rehearsal
      When I switch from Plan to Rehearse and back
      Then the map instance is unchanged
      And the current editing destination is explicitly labelled
      And no itinerary item or trip status is changed

    Scenario: Edit and return to an experiment
      Given an experiment is paused at a museum visit
      When I move that visit to 14:00 in the Experiment editor and save
      Then only the draft visit changes
      And Follow edited item selects 14:00 while remaining paused
      And diagnostics reflect the draft

    Scenario: Keep the inspection time after an edit
      Given I choose Keep current time
      When I save an experiment edit
      Then the selected day and clock time remain unchanged
      And playback remains paused

  Rule: Day playback is controllable and deterministic
    Scenario: Full-day playback with jumps
      When I select a day
      Then it is paused at 00:00
      When I jump to 09:00 and press Play at 4x
      Then 1 real second advances 4 trip minutes
      And ordinary gaps are not skipped
      And playback pauses at midnight with a Next day action

    Scenario: Scrub with and without snapping
      When I scrub to a time between activities with Snap to stops disabled
      Then playback pauses at that time and reconstructs its state
      When I enable Snap to stops and scrub near an eligible start
      Then the selected time snaps to that start
      And playback requires an explicit Play action

    Scenario: A large frame cannot skip a conflict
      Given an overlap begins within the next clock advance
      When a delayed animation frame would pass the overlap boundary
      Then playback stops at that boundary and displays the conflict

    Scenario: Backgrounding pauses playback
      Given rehearsal is playing
      When the app becomes backgrounded and later returns
      Then playback remains paused without catch-up movement

  Rule: Incomplete schedules stay inspectable
    Scenario Outline: Incomplete item timing
      Given an item has <timing>
      When I inspect its rehearsal state
      Then its behavior is <behavior>
      Examples:
        | timing | behavior |
        | no start | excluded and offered for scheduling |
        | invalid start | excluded with an invalid-time diagnostic |
        | valid start only | playable with a visual fade and Duration unknown |
        | conflicting end and duration | explicit valid end takes precedence with a contradiction diagnostic |
        | end before start | ambiguous end with no invented next-day arrival |

    Scenario: Empty and untimed days
      Given the selected day has no eligible timed activity
      When I open rehearsal
      Then Play is disabled with an explanation
      And day navigation and diagnostic inspection remain available

    Scenario: A stay does not block sightseeing
      Given a stay overlaps a timed sightseeing activity
      When I rehearse that interval
      Then the stay appears as background accommodation context
      And it does not trigger an activity-overlap pause

    Scenario: Device time zones do not change written schedules
      When the same experiment is projected in two different device time zones
      Then its written day/time positions and diagnostics are identical

  Rule: Route movement never creates false certainty
    Scenario: Chronology contradicts saved order
      Given saved order is Museum then Lunch
      And Lunch starts before Museum
      When I rehearse the day
      Then Lunch precedes Museum in playback
      And the order mismatch is flagged without changing saved order
      And a Museum-to-Lunch route is not reused as Lunch-to-Museum evidence

    Scenario: Early automatic transfer
      Given an activity ends at 12:00 and the next starts at 13:00
      And a matching usable route takes 20 minutes
      When playback reaches 12:00
      Then simulated travel runs until 12:20
      And the remaining 40 minutes are waiting
      And movement is labelled Simulated

    Scenario: Late automatic transfer
      Given an activity ends at 12:00 and the next starts at 12:15
      And a matching usable route takes 30 minutes
      When playback reaches 12:15
      Then the next activity says Scheduled now and still travelling
      And an estimated 15-minute shortfall is shown
      And arrival remains 12:30 without acceleration
      And playback pauses on arrival without editing either itinerary

    Scenario: Explicit transport owns its leg
      Given a valid transport item unambiguously connects two stops
      When I rehearse that leg
      Then movement uses the transport item's scheduled interval illustratively
      And no duplicate automatic transfer is inserted
      And route-duration mismatch is assessed separately

    Scenario Outline: Unusable movement evidence
      Given a leg has <evidence>
      When I inspect the leg
      Then it is Not assessed where evidence is insufficient
      And no inferred moving traveller is rendered for that unresolved leg
      Examples:
        | evidence |
        | missing coordinates |
        | a stale route |
        | only a straight-line fallback |
        | unknown departure time |
        | ambiguous transport association |

    Scenario: Calculate draft transfers explicitly
      Given the experiment changes a stop location
      When I request Calculate missing transfers after reviewing provider disclosure
      Then matching results are stored with the experiment
      And real itinerary coordinates and route records are unchanged

    Scenario: A late route response is stale
      Given a draft calculation is pending
      When I change its endpoint before the response arrives
      Then the old response cannot become current route evidence

    Scenario: Offline calculation remains non-blocking
      Given routing is unavailable
      When I request missing transfers
      Then I see an explanation and retry option
      And timeline inspection still works with Not assessed legs

    Scenario: Lock the camera while the traveller advances
      Given camera follow is enabled
      When I pan the map or disable follow
      Then the camera holds the chosen view while the clock continues
      When I choose Follow traveller
      Then tracking resumes

  Rule: Conflicts require explicit inspection or edits
    Scenario: Overlapping activities
      Given Museum runs from 10:00 to 12:00 and Lunch starts at 11:30
      When playback reaches 11:30
      Then it pauses and presents both activities
      And Inspect, Try shifting later items, and Jump to lunch are available
      And Jump changes inspection only

    Scenario: Preview a constrained cascade
      Given a transfer arrives late and later activities have spare gaps
      When I choose Try shifting later items
      Then I see a proposal preserving known durations and consuming slack
      And booking anchors, unknown timing, and midnight stop propagation
      And unresolved conflicts remain explicit
      When I confirm a current preview
      Then only the draft changes

    Scenario: Cancel or invalidate a cascade preview
      When I cancel a preview or its draft revision changes before confirmation
      Then no stale proposal is applied

  Rule: Experiments survive without lying about storage
    Scenario: Resume a saved experiment
      Given draft edits have been confirmed saved
      When I close and reopen the app
      Then Resume experiment and Discard are offered
      And resuming restores the experiment paused

    Scenario: Autosave fails
      Given local storage rejects a draft save
      When I continue inspecting the experiment
      Then in-memory edits are preserved
      And Experiment not saved, Retry, Download backup, and Share backup are shown
      And initiating a share does not mark the draft saved

    Scenario: Another tab takes ownership
      Given one tab owns draft editing
      When another tab explicitly takes over
      Then the original tab cannot save or Apply with its old writer token
      And its unsaved in-memory work remains available for backup

  Rule: Apply is reviewed and atomic
    Scenario: Merge independent real-plan edits
      Given the draft changes a visit time
      And the real plan independently changes its notes
      When I review and Apply the experiment
      Then both non-conflicting changes survive
      And the successful result becomes the new baseline

    Scenario: Resolve conflicting edits
      Given draft and real plan change the same field differently
      When I review Apply
      Then Keep plan or Use experiment is required
      And deletion versus edit and structural day-order conflicts also require resolution

    Scenario: Delete a booking-linked item safely
      Given a draft deletes an item linked to a booking with attachments
      When I review Apply
      Then item deletion and link removal are explicit
      And the review states the reservation is unchanged
      When Apply succeeds
      Then the item link is removed but the booking and attachments remain

    Scenario: Review becomes stale
      Given an Apply review is open
      When the real plan or booking links change before commit
      Then Apply requires refreshed review rather than overwriting those changes

    Scenario: Apply fails midway
      Given several accepted item changes
      When the transaction encounters a write failure
      Then none of the real-plan changes commit
      And the original recoverable experiment remains available
      And retry cannot duplicate created items

    Scenario: Discard after an earlier Apply
      Given I applied one set of changes and made more draft edits
      When I discard the experiment
      Then the earlier applied changes remain in the real plan

  Rule: Backups are recoverable and explicit
    Scenario: Download or share selected outputs
      Given a saved or unsaved experiment
      When I export a recovery package and readable change report
      Then included sensitive itinerary context is disclosed
      And credentials and booking attachments are excluded
      And supported device sharing or local download is available

    Scenario: Restore to an existing trip
      Given a valid backup and a current real trip
      When I import the package
      Then it restores for review using its original baseline
      And no pending changes are applied automatically
      And an existing draft is not silently replaced

    Scenario: Restore when the original trip is missing
      Given a valid backup without its original local trip
      When I confirm creating a separate planning trip
      Then item and day identities are remapped consistently
      And no booking records or attachments are fabricated
      And no existing trip is overwritten

    Scenario: Reject unsafe or unsupported backup
      Given a malformed, oversized, or unsupported backup
      When I import it
      Then validation explains the rejection
      And neither the real plan nor an existing draft is modified
```

---

## Task Breakdown

Each logical chunk follows failing tests → implementation → focused checks. This is a dependent epic, not a set of independent parallel UI tasks.

| ID   | Task                                                                                                            | Priority | Dependencies     | Status  |
| ---- | --------------------------------------------------------------------------------------------------------------- | -------- | ---------------- | ------- |
| T1   | Establish rehearsal domain types and pure schedule contract; replace uncertain assumptions with explicit states | High     | None             | pending |
| T1.1 | Test chronology, invalid/unknown times, stays, local clock, overlap and midnight boundaries                     | High     | T1               | pending |
| T1.2 | Implement directed evidence matching, transport ownership, travel/wait state reconstruction                     | High     | T1               | pending |
| T1.3 | Implement pure cascade previews with anchors, slack and stopping constraints                                    | High     | T1.2             | pending |
| T2   | Add experiment migration/repository, validated snapshots, revisions and autosave status                         | High     | T1               | pending |
| T2.1 | Implement single-writer ownership, explicit takeover and stale-write fencing                                    | High     | T2               | pending |
| T2.2 | Implement draft-only item commands and preserve unedited item fields/coordinates                                | High     | T2.1             | pending |
| T3   | Implement three-way reconciliation and coherent location/day/order conflict groups                              | High     | T2.2             | pending |
| T3.1 | Implement full review including booking links and current-plan preconditions                                    | High     | T3               | pending |
| T3.2 | Implement atomic Apply, baseline advancement and rollback/idempotency tests                                     | High     | T3.1             | pending |
| T4   | Add explicit draft route adapter, provider disclosure, signature invalidation and failure states                | High     | T1.2, T2         | pending |
| T5   | Implement deterministic playback controller, speeds, stepping, scrubbing/snap and lifecycle pauses              | High     | T1.2             | pending |
| T5.1 | Integrate same-map Plan/Rehearse sheet and clear experiment editor/save indicators                              | High     | T2.2, T3.2, T5   | pending |
| T5.2 | Integrate traveller, camera-follow release/lock, reduced motion and usable-space geometry                       | High     | T4, T5.1         | pending |
| T5.3 | Integrate diagnostic actions, cascade previews, edit-return choices and Apply review                            | High     | T1.3, T3.2, T5.1 | pending |
| T6   | Implement versioned recovery package, readable report and sensitive-content inclusion preview                   | High     | T2               | pending |
| T6.1 | Implement validated restore, existing-draft confirmation and missing-trip recovery                              | High     | T3.2, T6         | pending |
| T6.2 | Integrate download/share capability fallbacks and autosave-failure recovery actions                             | High     | T5.1, T6.1       | pending |
| T7   | Wire active Cucumber scenarios and browser workflows; verify database-negative safety assertions                | High     | T5.3, T6.2       | pending |
| T7.1 | Run cold-profile real-browser mobile/desktop QA and geometric/reduced-motion checks                             | High     | T7               | pending |
| T7.2 | Run full validation and graph change analysis; reconcile issue/docs with delivered evidence                     | High     | T7.1             | pending |

### Delivery waves

1. Schedule engine and adversarial fixtures (T1 family).
2. Persistent experiments and safe Apply (T2–T3).
3. Draft route calculation and playback/UI (T4–T5).
4. Backup/recovery (T6).
5. Full automated and real-browser acceptance (T7).

Old draft PR old-165 contains stale CI-only changes, not rehearsal implementation. Recreate/reconcile its branch from current main as a separate authorized implementation setup step; do not merge obsolete workflow changes merely to reuse its branch name.

---

## Exit Criteria

- [ ] Every Must-Have scenario passes in active CI; no new rehearsal scenario is hidden behind `@legacy`.
- [ ] Unit and transactional tests cover schedule uncertainty, state reconstruction, cascade limits, three-way conflicts, stale writers/reviews, rollback, and import validation.
- [ ] Draft playback, edits, calculations, backup, and restore-to-review produce no unauthorized real-plan mutations.
- [ ] Successful Apply changes all reviewed items atomically and preserves booking records/attachments; failed Apply changes none.
- [ ] Recovery works after reload; autosave failure is truthful and offers both backup forms.
- [ ] Existing creation, guided planning, item CRUD, bookings, budget, import/export and map tests remain green.
- [ ] Build, type-check, lint, formatting, unit, Playwright and active Cucumber gates pass; dependencies remain audited.
- [ ] Cold-profile production-preview walkthrough at mobile and desktop widths validates pointer interactions, persistence and map-instance preservation.
- [ ] Geometric assertions show controls/readouts are not covered by sheet, map rail, main navigation, or FAB; DOM visibility alone is insufficient.
- [ ] Keyboard navigation and labelled controls work without global shortcuts stealing editor input; reduced-motion mode avoids animated camera movement.
- [ ] Offline/provider failure retains schedule inspection and honest Not assessed states; no promise of uncached map availability.
- [ ] Representative long/dense trips remain responsive during playback and scrubbing; record fixture size and observed behavior in QA evidence.
- [ ] No unexpected console/page errors, WebGL context loss, leaked playback loops or stale route responses.
- [ ] GitNexus impact is run before production edits; complete graph change detection and focused risk review precede commits.
- [ ] Final documentation records delivered behavior and validation; no Live Trip/GPS/sync work is silently included.

---

## References

- Epic 5.5 issue old-164 — idea seed; this approved contract supersedes stale shell/component suggestions in its comments.
- Draft PR old-165 — stale CI-only branch, not implementation evidence.
- Epic 10 integration old-146 — current map-first baseline.
- Live Trip issue old-7 — future consumer, not part of this feature.
- `docs/specs/project/2026-03-22-trkip-planner-design.md` — roadmap and domain principles.
- `docs/specs/epic-6-live-trip-mode/2026-04-12-epic-6-live-trip-mode-design.md` — future design; migration numbering and layout assumptions are stale.
- `docs/specs/epic-2-itinerary-planner/f2-6-trip-overview-navigation/2026-04-09-f2-6-trip-overview-navigation-design.md` — historical timeline intent, not current shell requirements.
- `docs/specs/epic-10-full-flow-stabilization/f10-2-new-trip-flow/2026-04-13-f10-2-happy-path-walkthrough.md` — regression baseline and manual geometry checks.
- `docs/specs/CONVENTIONS.md` — repository spec conventions.

---

_Authored by: gpt-6-astra, from the user-approved brainstorm-grill design. The configured model is outside the Clault Kiper S/O/H naming scheme._
