/**
 * Unit tests for scaffoldDays.
 *
 * All tests use an in-memory fake repository — no real SQLite adapter is
 * required.  The `generateId` factory is injected deterministically so
 * assertions on created rows remain stable across runs.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  scaffoldDays,
  type IDayScaffoldRepo,
  type ScaffoldDaysParams,
} from '../scaffoldDays'
import type { DayPlan } from '../plan-days'
import type { PersistedDay } from '@/domains/trip/models/persisted'

// ── In-memory fake repository ─────────────────────────────────────────────────

function makeRepo(initial: PersistedDay[] = []): IDayScaffoldRepo & {
  rows: PersistedDay[]
} {
  const repo = {
    rows: [...initial],
    findByTripId(tripId: string) {
      return Promise.resolve(repo.rows.filter((d) => d.trip_id === tripId))
    },
    findContent() {
      return Promise.resolve({
        withStops: new Set<string>(),
        withPins: new Set<string>(),
      })
    },
    saveDays(_tripId: string, _from: unknown, plan: DayPlan) {
      const changed = new Map(plan.change.map((day) => [day.id, day]))
      repo.rows = [
        ...repo.rows
          .filter((day) => !plan.removeIds.includes(day.id))
          .map((day) => changed.get(day.id) ?? day),
        ...plan.create,
      ].sort((a, b) => a.day_number - b.day_number)
      return Promise.resolve()
    },
  }
  return repo
}

// ── ID factory ────────────────────────────────────────────────────────────────

let idSeq = 0
function makeIdGen(): () => string {
  idSeq = 0
  return () => `test-id-${++idSeq}`
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const TRIP_ID = 'trip-abc'

function makeDay(
  overrides: Partial<PersistedDay> & { day_number: number; date: string },
): PersistedDay {
  return {
    id: `existing-${overrides.day_number}`,
    trip_id: TRIP_ID,
    format_version: '1.0',
    body: '',
    ...overrides,
  }
}

function params(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): ScaffoldDaysParams {
  return { tripId: TRIP_ID, startDate, endDate }
}

// ── Test suite ────────────────────────────────────────────────────────────────

describe('scaffoldDays', () => {
  let generateId: () => string

  beforeEach(() => {
    generateId = makeIdGen()
  })

  // ── Guard conditions ──────────────────────────────────────────────────────

  describe('guard conditions', () => {
    it('keeps both ends of a trip of 1,000 days across a leap day', async () => {
      const repo = makeRepo()
      await scaffoldDays(params('2026-04-01', '2028-12-25'), repo, generateId)
      expect(repo.rows).toHaveLength(1000)
      expect(repo.rows.at(-1)?.date).toBe('2028-12-25')
    })

    it('leaves a saved trip alone when its dates span 1,001 days', async () => {
      const repo = makeRepo()
      await expect(
        scaffoldDays(params('2026-04-01', '2028-12-26'), repo, generateId),
      ).rejects.toThrow(
        'This trip is too long for Tabiki. It has more than 1,000 days. Look at the year of its dates.',
      )
      expect(repo.rows).toHaveLength(0)
    })

    it('is a no-op when startDate is null', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params(null, '2025-01-05'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([])
      expect(result.outOfRangeDayNumbers).toEqual([])
      expect(repo.rows).toHaveLength(0)
    })

    it('is a no-op when endDate is null', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params('2025-01-01', null),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([])
      expect(result.outOfRangeDayNumbers).toEqual([])
      expect(repo.rows).toHaveLength(0)
    })

    it('is a no-op when both dates are undefined', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params(undefined, undefined),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([])
      expect(result.outOfRangeDayNumbers).toEqual([])
      expect(repo.rows).toHaveLength(0)
    })

    it('is a no-op when endDate precedes startDate', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params('2025-01-05', '2025-01-01'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([])
      expect(result.outOfRangeDayNumbers).toEqual([])
      expect(repo.rows).toHaveLength(0)
    })
  })

  // ── Day creation ──────────────────────────────────────────────────────────

  describe('day creation', () => {
    it('creates a single day when startDate equals endDate', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params('2025-06-10', '2025-06-10'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([1])
      expect(repo.rows).toHaveLength(1)
      expect(repo.rows[0]).toMatchObject({
        id: 'test-id-1',
        trip_id: TRIP_ID,
        format_version: '1.0',
        date: '2025-06-10',
        day_number: 1,
        body: '',
      })
    })

    it('creates the full inclusive range of days (3-day trip)', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params('2025-01-01', '2025-01-03'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([1, 2, 3])
      expect(repo.rows).toHaveLength(3)
      expect(repo.rows.map((d) => d.date)).toEqual([
        '2025-01-01',
        '2025-01-02',
        '2025-01-03',
      ])
      expect(repo.rows.map((d) => d.day_number)).toEqual([1, 2, 3])
    })

    it('creates days across a month boundary', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params('2025-01-30', '2025-02-01'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([1, 2, 3])
      expect(repo.rows.map((d) => d.date)).toEqual([
        '2025-01-30',
        '2025-01-31',
        '2025-02-01',
      ])
    })

    it('creates days across a year boundary', async () => {
      const repo = makeRepo()
      const result = await scaffoldDays(
        params('2024-12-31', '2025-01-02'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([1, 2, 3])
      expect(repo.rows.map((d) => d.date)).toEqual([
        '2024-12-31',
        '2025-01-01',
        '2025-01-02',
      ])
    })

    it('assigns each new row the injected generated ID', async () => {
      const repo = makeRepo()
      await scaffoldDays(params('2025-03-01', '2025-03-02'), repo, generateId)
      expect(repo.rows.map((d) => d.id)).toEqual(['test-id-1', 'test-id-2'])
    })
  })

  // ── Idempotency ───────────────────────────────────────────────────────────

  describe('idempotency', () => {
    it('returns empty createdDayNumbers when all days already exist', async () => {
      const existing = [
        makeDay({ day_number: 1, date: '2025-04-01' }),
        makeDay({ day_number: 2, date: '2025-04-02' }),
        makeDay({ day_number: 3, date: '2025-04-03' }),
      ]
      const repo = makeRepo(existing)
      const result = await scaffoldDays(
        params('2025-04-01', '2025-04-03'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([])
      expect(repo.rows).toHaveLength(3)
    })

    it('creates no duplicate days when called twice in succession', async () => {
      const repo = makeRepo()
      await scaffoldDays(params('2025-05-01', '2025-05-02'), repo, generateId)
      const result2 = await scaffoldDays(
        params('2025-05-01', '2025-05-02'),
        repo,
        makeIdGen(),
      )
      expect(result2.createdDayNumbers).toEqual([])
      expect(repo.rows).toHaveLength(2)
    })

    it('only appends the missing tail when the range is extended', async () => {
      const existing = [
        makeDay({ day_number: 1, date: '2025-07-01' }),
        makeDay({ day_number: 2, date: '2025-07-02' }),
      ]
      const repo = makeRepo(existing)
      // Trip end date extended by 2 days
      const result = await scaffoldDays(
        params('2025-07-01', '2025-07-04'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([3, 4])
      expect(repo.rows).toHaveLength(4)
      expect(repo.rows.map((d) => d.day_number)).toEqual([1, 2, 3, 4])
      expect(repo.rows.at(-1)?.date).toBe('2025-07-04')
    })

    it('preserves existing rows when extending — does not rewrite them', async () => {
      const original = makeDay({ day_number: 1, date: '2025-07-01' })
      const repo = makeRepo([original])
      await scaffoldDays(params('2025-07-01', '2025-07-02'), repo, generateId)
      const preserved = repo.rows.find((d) => d.day_number === 1)
      expect(preserved).toStrictEqual(original)
    })

    it('only appends missing gaps when day_numbers are non-contiguous', async () => {
      // Simulate a trip where day 1 and 3 exist but day 2 is missing.
      const existing = [
        makeDay({ day_number: 1, date: '2025-08-01' }),
        makeDay({ day_number: 3, date: '2025-08-03' }),
      ]
      const repo = makeRepo(existing)
      const result = await scaffoldDays(
        params('2025-08-01', '2025-08-03'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([2])
      expect(repo.rows).toHaveLength(3)
    })
  })

  // ── Out-of-range detection ────────────────────────────────────────────────

  describe('outOfRangeDayNumbers', () => {
    it('returns empty when all persisted days are within range', async () => {
      const existing = [
        makeDay({ day_number: 1, date: '2025-09-01' }),
        makeDay({ day_number: 2, date: '2025-09-02' }),
      ]
      const repo = makeRepo(existing)
      const result = await scaffoldDays(
        params('2025-09-01', '2025-09-02'),
        repo,
        generateId,
      )
      expect(result.outOfRangeDayNumbers).toEqual([])
    })

    it('flags day_numbers whose date is after the (shortened) end date', async () => {
      // Trip shortened: was 4 days, now 2.  Days 3 and 4 are beyond end.
      const existing = [
        makeDay({ day_number: 1, date: '2025-10-01' }),
        makeDay({ day_number: 2, date: '2025-10-02' }),
        makeDay({ day_number: 3, date: '2025-10-03' }),
        makeDay({ day_number: 4, date: '2025-10-04' }),
      ]
      const repo = makeRepo(existing)
      const result = await scaffoldDays(
        params('2025-10-01', '2025-10-02'),
        repo,
        generateId,
      )
      expect(result.outOfRangeDayNumbers).toEqual([3, 4])
      // No new rows created — 1 and 2 already exist.
      expect(result.createdDayNumbers).toEqual([])
    })

    it('flags day_numbers whose date is before the (moved later) start date', async () => {
      // Start date shifted forward — day 1 is now before the range.
      const existing = [
        makeDay({ day_number: 1, date: '2025-11-01' }),
        makeDay({ day_number: 2, date: '2025-11-02' }),
        makeDay({ day_number: 3, date: '2025-11-03' }),
      ]
      const repo = makeRepo(existing)
      const result = await scaffoldDays(
        params('2025-11-02', '2025-11-03'),
        repo,
        generateId,
      )
      expect(result.outOfRangeDayNumbers).toEqual([1])
    })

    it('derives out-of-range from persisted .date, not from day_number count alone', async () => {
      // A manually-created day whose date is far in the future.
      const existing = [
        makeDay({ day_number: 1, date: '2025-12-01' }),
        makeDay({ day_number: 2, date: '2025-12-02' }),
        makeDay({ day_number: 3, date: '2026-01-15' }), // manually added, out of range
      ]
      const repo = makeRepo(existing)
      const result = await scaffoldDays(
        params('2025-12-01', '2025-12-03'),
        repo,
        generateId,
      )
      // The numbers follow the dates, so the missing 3 December becomes day 3.
      expect(result.createdDayNumbers).toEqual([3])
      expect(result.outOfRangeDayNumbers).toEqual([4])
    })

    it('returns out-of-range list sorted ascending', async () => {
      const existing = [
        makeDay({ day_number: 4, date: '2026-02-04' }),
        makeDay({ day_number: 2, date: '2026-02-02' }),
        makeDay({ day_number: 1, date: '2026-02-01' }),
        makeDay({ day_number: 3, date: '2026-02-03' }),
      ]
      const repo = makeRepo(existing)
      // Range covers only day 2 and 3
      const result = await scaffoldDays(
        params('2026-02-02', '2026-02-03'),
        repo,
        generateId,
      )
      expect(result.outOfRangeDayNumbers).toEqual([1, 4])
    })
  })

  // ── Mixed create + out-of-range ───────────────────────────────────────────

  describe('combined scaffold and warning', () => {
    it('creates missing days AND reports out-of-range days in the same call', async () => {
      // Trip has days 1..3 but day 3 is out of range. 3 and 4 March are missing.
      const existing = [
        makeDay({ day_number: 1, date: '2026-03-01' }),
        makeDay({ day_number: 2, date: '2026-03-02' }),
        makeDay({ day_number: 3, date: '2026-03-15' }), // out of range
      ]
      const repo = makeRepo(existing)
      // 4-day trip: days 1..4
      const result = await scaffoldDays(
        params('2026-03-01', '2026-03-04'),
        repo,
        generateId,
      )
      expect(result.createdDayNumbers).toEqual([3, 4])
      expect(result.outOfRangeDayNumbers).toEqual([5])
      expect(repo.rows.map((row) => row.date)).toEqual([
        '2026-03-01',
        '2026-03-02',
        '2026-03-03',
        '2026-03-04',
        '2026-03-15',
      ])
    })
  })
})
