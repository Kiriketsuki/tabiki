/**
 * scaffoldDays — idempotent day-scaffold helper for F10.3 (Guided Planning).
 *
 * Given a trip's ID and inclusive date range, ensures the full set of
 * day rows (day_number 1..N) exists in the repository.  Existing rows are
 * never rewritten or deleted; only missing day_numbers are appended.
 *
 * Intentionally dependency-injected so that unit tests can supply a
 * plain in-memory fake without booting a real SQLite adapter.
 */

import type { PersistedDay } from '@/domains/trip/models/persisted'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'

// ── Constants ─────────────────────────────────────────────────────────────────

const FORMAT_VERSION = '1.0'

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
  create(day: PersistedDay): Promise<PersistedDay>
}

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
 * Ensure the inclusive day range [startDate..endDate] is fully represented
 * as persisted rows.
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

  // ── Guard: both dates must be present and non-empty ───────────────────────
  if (!startDate || !endDate) {
    return { createdDayNumbers: [], outOfRangeDayNumbers: [] }
  }

  // ── Guard: end must not precede start ─────────────────────────────────────
  if (endDate < startDate) {
    return { createdDayNumbers: [], outOfRangeDayNumbers: [] }
  }

  // ── Build the inclusive target date list ──────────────────────────────────
  // Date strings compare correctly with lexicographic '<'/'>' because they
  // are in YYYY-MM-DD format, so no Date object conversion is needed here.
  const targetDates: string[] = []
  let cursor = startDate
  while (cursor <= endDate) {
    targetDates.push(cursor)
    cursor = addDaysISO(cursor, 1)
  }
  const targetDayCount = targetDates.length

  // ── Load existing days from the repository ────────────────────────────────
  const existingDays = await repo.findByTripId(tripId)
  const existingDayNumbers = new Set(existingDays.map((d) => d.day_number))

  // ── Derive out-of-range day_numbers from persisted .date values ───────────
  // A row is "out of range" when its stored date falls outside the current
  // trip window, regardless of its sequential day_number position.
  const outOfRangeDayNumbers = findOutOfRangeDayNumbers(
    existingDays,
    startDate,
    endDate,
  )

  // ── Create only the missing day_number rows ───────────────────────────────
  const createdDayNumbers: number[] = []

  for (let dayNum = 1; dayNum <= targetDayCount; dayNum++) {
    if (existingDayNumbers.has(dayNum)) continue

    const date = addDaysISO(startDate, dayNum - 1)
    const day: PersistedDay = {
      id: generateId(),
      trip_id: tripId,
      format_version: FORMAT_VERSION,
      date,
      day_number: dayNum,
      body: '',
    }

    await repo.create(day)
    createdDayNumbers.push(dayNum)
  }

  return { createdDayNumbers, outOfRangeDayNumbers }
}
