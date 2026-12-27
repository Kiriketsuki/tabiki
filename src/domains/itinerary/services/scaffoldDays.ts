/**
 * scaffoldDays — idempotent day-scaffold helper for F10.3 (Guided Planning).
 *
 * Given a trip's ID and inclusive date range, makes sure that the trip has one
 * day row for each date. See plan-days.ts for the rules. A day that holds a stop,
 * a pin or a text never goes away.
 *
 * Intentionally dependency-injected so that unit tests can supply a
 * plain in-memory fake without booting a real SQLite adapter.
 */

import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PlannedFrom } from '@/domains/trip/repositories/DayRepository'
import {
  planDays,
  type DayContent,
  type DayPlan,
} from '@/domains/itinerary/services/plan-days'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'

// ── Public types ──────────────────────────────────────────────────────────────

export interface ScaffoldDaysParams {
  /** The trip these days belong to. */
  readonly tripId: string
  /** ISO-8601 trip start date (YYYY-MM-DD), or absent/empty for a no-op. */
  readonly startDate: string | null | undefined
  /** ISO-8601 trip end date (YYYY-MM-DD), or absent/empty for a no-op. */
  readonly endDate: string | null | undefined
}

export interface ScaffoldDaysResult {
  /** True when this call saved anything, so a screen must read the trip again. */
  readonly changed: boolean
  /**
   * day_number values for rows that were newly persisted during this call.
   * Empty when the range was already fully scaffolded (idempotent case).
   */
  readonly createdDayNumbers: readonly number[]
  /**
   * day_number values of *pre-existing* rows whose `date` field falls
   * outside the current trip date range.  Derived from persisted `.date`
   * values so this catches shortened trips and manually-created extra days
   * — not merely a `day_number > targetCount` comparison.
   */
  readonly outOfRangeDayNumbers: readonly number[]
}

/**
 * Minimal repository surface consumed by `scaffoldDays`.
 *
 * `DayRepository` satisfies this interface at runtime; tests may pass any
 * plain object with matching methods.
 */
export interface IDayScaffoldRepo {
  findByTripId(tripId: string): Promise<PersistedDay[]>
  findContent(tripId: string): Promise<DayContent>
  saveDays(
    tripId: string,
    plannedFrom: PlannedFrom,
    plan: DayPlan,
  ): Promise<void>
}

export class MissingDaysError extends Error {
  constructor(
    readonly dates: readonly string[],
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : 'Could not add days.', {
      cause,
    })
  }
}

export const isEmptyPlan = (plan: DayPlan): boolean =>
  plan.create.length + plan.change.length + plan.removeIds.length === 0

export function findOutOfRangeDayNumbers(
  days: readonly PersistedDay[],
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): number[] {
  if (!startDate || !endDate || endDate < startDate) {
    return []
  }

  return days
    .filter((day) => day.date < startDate || day.date > endDate)
    .map((day) => day.day_number)
    .sort((a, b) => a - b)
}

// ── Implementation ────────────────────────────────────────────────────────────

/**
 * Ensure that each date of [startDate..endDate] has one persisted day. It writes
 * nothing when the days are already right.
 *
 * @param params     Trip identification and date range.
 * @param repo       Repository implementing {@link IDayScaffoldRepo}.
 * @param generateId Optional ID factory injected for deterministic testing.
 *                   Defaults to {@link generateNanoid} (12-char CSPRNG string).
 * @returns          Created and out-of-range day_numbers.
 */
export async function scaffoldDays(
  params: ScaffoldDaysParams,
  repo: IDayScaffoldRepo,
  generateId: () => string = generateNanoid,
): Promise<ScaffoldDaysResult> {
  const { tripId, startDate, endDate } = params
  if (!startDate || !endDate || endDate < startDate) {
    return {
      changed: false,
      createdDayNumbers: [],
      outOfRangeDayNumbers: [],
    }
  }

  const days = await repo.findByTripId(tripId)
  const content = await repo.findContent(tripId)
  const plan = planDays(
    { tripId, days, content, startDate, endDate },
    generateId,
  )
  const changed = !isEmptyPlan(plan)
  if (changed) {
    const trip = { start_date: startDate, end_date: endDate }
    try {
      await repo.saveDays(tripId, { trip, days }, plan)
    } catch (error) {
      if (!plan.create.length) throw error
      throw new MissingDaysError(
        plan.create.map((day) => day.date),
        error,
      )
    }
  }

  const changedDays = new Map(plan.change.map((day) => [day.id, day]))
  const kept = days
    .filter((day) => !plan.removeIds.includes(day.id))
    .map((day) => changedDays.get(day.id) ?? day)
  return {
    changed,
    createdDayNumbers: plan.create.map((day) => day.day_number),
    outOfRangeDayNumbers: findOutOfRangeDayNumbers(kept, startDate, endDate),
  }
}
