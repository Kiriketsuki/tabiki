# Feature: Epic 5 — Budget & Money

## Overview

**User Story**: As a trip planner, I want to set a budget for my trip and see how bookings and daily spending track against it so that I can plan within my means and know at a glance whether I am on track.

**Problem**: trKip currently lets users plan itineraries and book travel, but there is no way to set a budget, see what big-ticket bookings are costing in a single currency, or know how much discretionary money is available per day. Without budget tools, trip planning stops at "what to do" and never answers "can I afford this?".

**Out of Scope**:

- F5.6 Live expense tracking — deferred to Phase 3, implemented alongside Epic 6 (Live Trip Mode)
- Actual-vs-planned spending reconciliation (no "actuals" concept in this epic)
- Receipt/menu photo capture (belongs with F4.6b / F6.4)
- Historical exchange rate lookup (only current rates, 7-day tolerance)
- Non-frankfurter.app rate providers
- Custom user-defined budget categories (fixed set of five)

---

## Success Condition

> This feature is complete when a user can create a budget for a trip in any currency, have booking costs automatically roll up into the matching category with manual override, see a dashboard showing remaining budget / category breakdown / daily burn rate in their home currency, and view a pill indicator on each booking card showing its budget impact — all working offline using cached exchange rates up to 7 days old.

---

## Open Questions

| #   | Question                                                                                                                                                                                                                | Raised By | Resolved |
| :-- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------- | :------- |
| 1   | Should the app-level default home currency be set during first-run onboarding or deferred to settings with an implicit default (e.g., USD)?                                                                             | spec      | [ ]      |
| 2   | When a booking's `cost_currency` differs from the home currency and rates are stale (>7 days), should totals display the stale conversion or fall back to showing only the original currency on the affected line item? | spec      | [ ]      |
| 3   | If a user reassigns a booking from "flights" to "misc", should that override persist across the `.trkip` export/import cycle?                                                                                           | spec      | [ ]      |

---

## Scope

### Must-Have

**F5.1 — Trip budget creation**

- User can create a `BudgetPlan` for a trip with a total amount, a home currency, and allocations for the five fixed categories (`flights`, `hotels`, `food`, `activities`, `misc`).
- Allocations can be entered in any currency; they are stored in the trip's home currency after conversion via `CurrencyService`.
- Sum of category allocations does not need to equal total — the delta is shown as "unallocated".
- Acceptance: creating a budget persists a row in `budget_plans` and five rows in `budget_categories`, one per category.

**F5.2 — Booking cost integration**

- Bookings with a `cost_amount` and `cost_currency` are automatically counted against a category inferred from `booking.type` (flight→flights, hotel→hotels, activity→activities, restaurant→food, generic→misc).
- User can override per-booking: exclude a booking from the budget entirely, or reassign it to a different category.
- Overrides are stored in a new `booking_budget_overrides` table keyed by `booking_id`, so changing a booking's type doesn't lose the manual assignment.
- Acceptance: `BudgetService.computeCategoryActuals(tripId)` returns a per-category sum that respects overrides.

**F5.3 — Daily spending (computed view only)**

- No separate input. Daily discretionary budget is computed as `(food + activities + misc allocations) / tripLength` where `tripLength` is `end_date - start_date + 1` in whole days.
- Displayed on the dashboard and on each day view.
- Acceptance: changing a discretionary category allocation or trip date range recomputes the daily figure reactively.

**F5.4 — Multi-currency support**

- `CurrencyService` fetches rates from `https://api.frankfurter.app/latest` when online; caches rows in `exchange_rate_cache`.
- App-level default home currency stored in app settings; each trip may override at creation or anytime via Budget settings.
- Every monetary input (category allocation, booking cost) has a currency picker defaulting to the trip's home currency.
- Rates ≤7 days old are used silently. Rates >7 days old display a "rates may be outdated" indicator next to any converted figure. If no cached rate exists and offline, the affected figure shows the original currency only with a tooltip explaining why.
- Acceptance: when offline with stale cache, the dashboard still renders; stale indicator is visible on any converted figure.

**F5.5 — Budget dashboard**

- Layout B (confirmed in brainstorm): donut chart on the left showing category breakdown (allocated vs actual), stats panel on the right showing Total Budget / Remaining / Daily Burn Rate.
- Reachable as a top-level tab within a trip alongside Itinerary, Map, Bookings.
- Also shows inline budget context on each booking card:
  - Default state: cost + original currency only
  - Pill indicator showing remaining category budget (red if over)
  - Tapping the pill expands to show the % progress bar and the "remaining X after this" detail
- Acceptance: the dashboard opens on a trip with a budget and renders donut + stats in under 200ms on mid-range mobile (perceived instant).

**F5.1b — Budget setup entry points**

- Optional "Set budget" step in the trip creation flow, skippable.
- If skipped, the Budget tab shows a "Set up your budget" empty state with a single CTA rather than empty charts.

### Should-Have

- Over-budget warning banner on the dashboard when any category's actual exceeds its allocation.
- Currency picker remembers the last 3 used currencies across the app for quick re-selection.

### Nice-to-Have

- Export a budget summary as a standalone `.trkip` appendix field (so the budget survives round-trip through export/import).
- "Copy budget from previous trip" shortcut when creating a new budget.

---

## Technical Plan

**Affected Components**:

- `src/domains/budget/` — entire domain (currently scaffolded, all `.gitkeep`)
  - `models/` — `budget-types.ts`, `persisted.ts`, `ids.ts`
  - `repositories/` — `BudgetPlanRepository.ts`, `BudgetCategoryRepository.ts`, `BookingBudgetOverrideRepository.ts`, `ExchangeRateCacheRepository.ts`
  - `services/` — `BudgetService.ts`, `CurrencyService.ts`
  - `stores/` — `budget-store.ts` (Pinia)
  - `components/` — `BudgetDashboard.vue`, `BudgetSetupForm.vue`, `CategoryAllocationInput.vue`, `CurrencyPicker.vue`, `BookingBudgetPill.vue`, `StaleRateBadge.vue`, `EmptyBudgetState.vue`
  - `views/` — `BudgetView.vue` (top-level trip tab)
- `src/domains/booking/components/` — booking card component gets the `<BookingBudgetPill>` slot
- `src/domains/trip/views/` — trip creation flow gets an optional `<BudgetSetupForm>` step
- `src/shared/db/migrations/005-budget-tables.ts` — new migration
- `src/shared/db/migrations/index.ts` — register migration 005
- `src/app/router.ts` (or equivalent) — route for the Budget tab
- `features/budget/` — new Gherkin feature files

**Data Model Changes** (Migration 005):

```sql
CREATE TABLE IF NOT EXISTS budget_plans (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL UNIQUE,
  home_currency TEXT NOT NULL,          -- ISO 4217
  total_amount REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_budget_plans_trip_id ON budget_plans(trip_id);

CREATE TABLE IF NOT EXISTS budget_categories (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('flights','hotels','food','activities','misc')),
  allocated_amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,               -- always equals parent plan's home_currency at write time
  UNIQUE(plan_id, category),
  FOREIGN KEY (plan_id) REFERENCES budget_plans(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_budget_categories_plan_id ON budget_categories(plan_id);

CREATE TABLE IF NOT EXISTS booking_budget_overrides (
  booking_id TEXT PRIMARY KEY,
  excluded INTEGER NOT NULL DEFAULT 0,  -- 0 = counted, 1 = excluded from budget
  override_category TEXT,               -- NULL = use type-derived default, else one of the five
  updated_at TEXT NOT NULL,
  CHECK (override_category IS NULL OR override_category IN ('flights','hotels','food','activities','misc')),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS exchange_rate_cache (
  base_currency TEXT NOT NULL,          -- ISO 4217
  target_currency TEXT NOT NULL,        -- ISO 4217
  rate REAL NOT NULL,
  fetched_at TEXT NOT NULL,             -- ISO 8601
  PRIMARY KEY (base_currency, target_currency)
);
```

App settings (existing settings mechanism) gains a single key: `default_home_currency` (string, ISO 4217).

**Service contracts**:

```typescript
// BudgetService aggregates from BudgetPlanRepository, BudgetCategoryRepository,
// BookingRepository, and BookingBudgetOverrideRepository. No cached totals.

interface BudgetSummary {
  readonly total: number
  readonly allocated: Record<BudgetCategory, number>
  readonly actual: Record<BudgetCategory, number> // from bookings, respecting overrides
  readonly remaining: number // total - sum(actual)
  readonly dailyBurnRate: number // discretionary / tripLength
  readonly homeCurrency: string
  readonly hasStaleRates: boolean
}

class BudgetService {
  computeSummary(tripId: string): Promise<BudgetSummary>
  createPlan(tripId: string, plan: BudgetPlanInput): Promise<BudgetPlan>
  updateAllocation(
    planId: string,
    category: BudgetCategory,
    amount: number,
    currency: string,
  ): Promise<void>
  setBookingOverride(
    bookingId: string,
    override: BookingBudgetOverride,
  ): Promise<void>
}

class CurrencyService {
  convert(
    amount: number,
    from: string,
    to: string,
  ): Promise<{ value: number; stale: boolean }>
  refreshRates(base: string): Promise<void> // best-effort, silent on network failure
  getRate(base: string, target: string): Promise<CachedRate | null>
}
```

Both services extend the existing repository pattern: they depend on `BaseRepository<T>` from `@/shared/db/BaseRepository` and never touch SQL directly outside their repositories.

**API Contracts**: None — fully offline domain. The only external HTTP call is to `https://api.frankfurter.app/latest?from=<base>`.

**Dependencies**:

- frankfurter.app (free, no API key, ~30 currencies) — external network
- No new npm packages beyond what Epic 0 pulled in (fetch via native `fetch` API; donut chart using existing styling system or a minimal inline SVG — to be confirmed in implementation, not this spec)
- Migration 005 — must run after 004

**Risks**:

| Risk                                                                                               | Likelihood | Mitigation                                                                                                                                                     |
| :------------------------------------------------------------------------------------------------- | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| frankfurter.app is unreachable when a user first sets up a budget (no cache to fall back to)       | Medium     | Show a clear "Rates unavailable — conversions will use 1:1 until we can fetch rates" state; let the user proceed; retry on next app open                       |
| Booking cost currency doesn't match any cached pair and we're offline                              | Medium     | Render the booking cost in its original currency only; exclude from rolled-up totals with a badge on the dashboard listing skipped bookings                    |
| Live `BookingRepository` queries become slow at scale (>500 bookings per trip)                     | Low        | Not a concern at realistic trip sizes; if it becomes one later, add `booking_budget_snapshots` in a follow-up (Approach B was considered and rejected for now) |
| `frankfurter.app` changes its API shape                                                            | Low        | Isolate all external calls in `CurrencyService.fetchRates()`; schema-validate with Zod; fall back to cache on parse failure                                    |
| Category rename / addition drift between `budget-types.ts` enum, SQL CHECK constraint, and UI list | Medium     | Single `BUDGET_CATEGORIES` const exported from `models/budget-types.ts`; migration SQL hand-written once and tested                                            |

---

## Acceptance Scenarios

```gherkin
Feature: Epic 5 — Budget & Money
  As a trip planner
  I want to budget my trip in any currency and see bookings roll up against categories
  So that I can plan within my means and spot over-budget categories before I travel

  Background:
    Given the trip "Japan Spring 2026" with home currency "SGD" exists
    And the app default home currency is "SGD"
    And the exchange rate cache contains "SGD→JPY = 110" fetched today

  Rule: Creating a budget plan

    Scenario: Create a budget during trip creation
      When I create a trip "Hokkaido Ski 2027" with home currency "SGD"
      And I fill in the optional budget step with total "5000"
      And I allocate "1500" to flights, "1200" to hotels, "800" to food, "800" to activities, "200" to misc
      Then a BudgetPlan row is persisted for "Hokkaido Ski 2027"
      And 5 BudgetCategory rows are persisted with the given allocations

    Scenario: Skip the budget step during trip creation
      When I create a trip "Weekend in KL" and skip the budget step
      Then no BudgetPlan row is persisted for "Weekend in KL"
      And opening the Budget tab shows the "Set up your budget" empty state
      And clicking the CTA opens the budget setup form

  Rule: Booking cost roll-up

    Scenario: Flight booking auto-counts against flights category
      Given a budget plan for "Japan Spring 2026" with "2000" allocated to flights
      When I add a flight booking "ANA NH803" with cost "88000" JPY
      Then the budget summary shows "800" SGD actual for flights
      And the booking card shows a green pill "remaining 1200 SGD in flights"

    Scenario: Reassign a booking to a different category
      Given a restaurant booking "Ichiran Shibuya" with cost "3000" JPY exists
      And the booking is auto-assigned to "food"
      When I override the booking's budget category to "activities"
      Then a booking_budget_overrides row is persisted with override_category = "activities"
      And the budget summary counts the booking under "activities" instead of "food"

    Scenario: Exclude a booking from the budget
      Given a hotel booking "Grandma's spare room" with cost "0" SGD exists
      When I exclude the booking from the budget
      Then a booking_budget_overrides row is persisted with excluded = 1
      And the booking is not counted in the budget summary
      And the booking card still shows the cost but no budget pill

  Rule: Multi-currency

    Scenario: Enter a category allocation in a foreign currency
      Given a budget plan for "Japan Spring 2026" with home currency "SGD"
      When I set the "food" allocation to "50000" JPY
      Then the stored allocation is approximately "454.55" SGD
      And the category is displayed as "~SGD 454.55" on the dashboard

    Scenario: Stale rates indicator
      Given the exchange rate cache entry for "SGD→JPY" is 10 days old
      When I open the Budget dashboard
      Then every converted figure shows a "rates may be outdated" indicator
      And the summary computes using the stale cached rate

    Scenario: Offline with no cached rate for a booking currency
      Given the app is offline
      And a booking has cost "200" USD but the cache has no SGD→USD pair
      When I open the Budget dashboard
      Then the booking's cost renders as "USD 200" only
      And the dashboard shows a warning listing bookings skipped from the summary

  Rule: Dashboard and daily burn rate

    Scenario Outline: Daily burn rate computation
      Given a trip with start_date "<start>" and end_date "<end>"
      And allocations of food "<food>", activities "<activities>", misc "<misc>", all in home currency
      When I compute the daily burn rate
      Then the daily burn rate equals "<expected>"

      Examples:
        | start       | end         | food | activities | misc | expected |
        | 2026-07-15  | 2026-07-22  | 560  | 560        | 140  | 160      |
        | 2026-07-15  | 2026-07-15  | 100  | 100        | 50   | 250      |
        | 2026-07-15  | 2026-07-16  | 0    | 0          | 0    | 0        |

  Rule: Inline booking budget pill

    Scenario: Tap the pill to expand
      Given a booking with a budget pill is visible
      When I tap the pill
      Then the card expands to show a category progress bar and "remaining <amount>" detail

    Scenario: Pill turns red when over budget
      Given a hotels category allocation of "1000" SGD
      And confirmed hotel bookings totalling "1200" SGD
      Then every hotel booking card shows a red "200 over hotels budget" pill
```

---

## Task Breakdown

| ID   | Task                                                                                                                                             | Priority | Dependencies | Status  |
| :--- | :----------------------------------------------------------------------------------------------------------------------------------------------- | :------- | :----------- | :------ |
| T1   | Domain models & types (BudgetCategory enum, ids, persisted interfaces, BUDGET_CATEGORIES const)                                                  | High     | None         | pending |
| T2   | Migration 005 — create `budget_plans`, `budget_categories`, `booking_budget_overrides`, `exchange_rate_cache`; register in `migrations/index.ts` | High     | T1           | pending |
| T3   | Repositories — BudgetPlanRepository, BudgetCategoryRepository, BookingBudgetOverrideRepository, ExchangeRateCacheRepository                      | High     | T1, T2       | pending |
| T4   | CurrencyService — fetch from frankfurter.app, cache writes, stale detection, offline fallback, Zod schema validation                             | High     | T3           | pending |
| T4.1 | CurrencyService unit tests — rate conversion, staleness logic, offline fallback                                                                  | High     | T4           | pending |
| T5   | BudgetService — computeSummary aggregating bookings + overrides, createPlan, updateAllocation, setBookingOverride                                | High     | T3, T4       | pending |
| T5.1 | BudgetService unit tests — category inference from booking type, override logic, daily burn rate computation                                     | High     | T5           | pending |
| T6   | Pinia budget-store — load/save plan, reactive summary, override actions                                                                          | High     | T5           | pending |
| T7   | App settings — `default_home_currency` key, used as default when creating a trip                                                                 | Med      | None         | pending |
| T8   | Budget feature Gherkin files under `features/budget/` — one per Rule from the Acceptance Scenarios section                                       | High     | None         | pending |
| T9   | UI: CurrencyPicker component                                                                                                                     | Med      | T1           | pending |
| T10  | UI: CategoryAllocationInput component (amount + CurrencyPicker)                                                                                  | Med      | T9           | pending |
| T11  | UI: BudgetSetupForm component                                                                                                                    | Med      | T10, T6      | pending |
| T12  | UI: BudgetDashboard component (Layout B: donut + stats panel)                                                                                    | Med      | T6           | pending |
| T13  | UI: BookingBudgetPill component + integration into booking card                                                                                  | Med      | T6           | pending |
| T14  | UI: EmptyBudgetState component for the "no plan yet" path                                                                                        | Low      | T11          | pending |
| T15  | UI: StaleRateBadge component; wire into all converted figures                                                                                    | Low      | T4           | pending |
| T16  | Routing: add Budget tab route under trip view; trip creation flow gets optional budget step                                                      | Med      | T11, T12     | pending |
| T17  | Wire acceptance scenarios to step definitions; get BDD tests green                                                                               | High     | T8, T16      | pending |
| T18  | Code review pass (`code-reviewer` agent) and fix CRITICAL/HIGH findings                                                                          | High     | T17          | pending |

---

## Exit Criteria

- [ ] All Must-Have Gherkin scenarios pass in CI
- [ ] Migration 005 runs cleanly on a fresh DB and on an existing DB with booking data
- [ ] No regressions on Epic 4 booking scenarios
- [ ] `BudgetService.computeSummary` unit tests cover: base case, override cases, stale rate, offline fallback, daily burn rate edge cases (single-day trip, zero discretionary)
- [ ] Dashboard renders under 200ms on a seeded trip with 20 bookings (perceived instant)
- [ ] `gitnexus_detect_changes()` confirms all modifications stayed within `src/domains/budget/`, the single migration file, and the expected UI integration points
- [ ] Offline-first smoke test: disconnect network, seed a cache, open the dashboard — all figures render

---

## References

- Master design: `docs/superpowers/specs/2026-03-22-trkip-planner-design.md` (Epic 5 section)
- Epic 1 design precedent: `docs/superpowers/specs/2026-03-24-epic-1-trip-data-model-design.md`
- Epic 4 (booking) integration points: `src/domains/booking/repositories/BookingRepository.ts`, `src/domains/booking/models/persisted.ts`
- GitHub issue: `Kiriketsuki/trKip-planner#6`
- GitHub PR: `Kiriketsuki/trKip-planner#15`
- frankfurter.app API: https://api.frankfurter.app/latest

---

_Authored by: Clault KiperS 4.6_
