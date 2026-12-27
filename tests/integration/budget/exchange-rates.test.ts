// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBudgetStore } from '@/domains/budget/stores/budget-store'
import type { BudgetSummary } from '@/domains/budget/models/persisted'
import { saveLastTableTime } from '@/domains/budget/services/last-rate-table'
import { BackupRepository } from '@/domains/trip-data/repositories/BackupRepository'
import {
  openAppDatabase,
  readSampleFiles,
  type AppDatabase,
} from '@test/helpers/app-database'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'
import { importService, TRIP } from '@test/helpers/full-sample-trip'
import {
  addYenAndBudget,
  rateRows,
  TABLE,
} from '@test/helpers/two-currency-trip'

// These tests use the real database and a mock of the rate service.

const DAY_MS = 24 * 60 * 60 * 1000
const service = vi.fn<typeof fetch>()

const answer = (table: Record<string, number>) =>
  ({ ok: true, json: () => Promise.resolve(rateRows(table)) }) as Response

const booked = ({ total, remaining }: BudgetSummary): number =>
  total - remaining

describe('The budget in Singapore dollars with bookings in euros and yen', () => {
  let app: AppDatabase

  const importTrip = async (
    change: (name: string, text: string) => string = addYenAndBudget,
  ) => {
    const files = [...readSampleFiles()].map(
      ([name, text]): [string, string] => [name, change(name, text)],
    )
    const result = await importService(app.db).importTrip(new Map(files))
    expect(result.status).toBe('success')
  }
  const openBudget = async () => {
    const store = createBudgetStore({ db: app.db })
    await store.loadForTrip(TRIP)
    const before = store.summary.value!
    await store.updateRates(TRIP)
    return { before, after: store.summary.value! }
  }
  const daysAgo = (days: number): string =>
    new Date(Date.now() - days * DAY_MS).toISOString()
  const makeRatesOlder = async (days: number) => {
    await app.db.execute('UPDATE exchange_rate_cache SET fetched_at = ?', [
      daysAgo(days),
    ])
    saveLastTableTime(daysAgo(days))
  }
  /** Writes what a restore writes. The time of the last table is no part of it. */
  const restoreRate = (
    base: string,
    target: string,
    rate: number,
    fetchedAt: string,
  ) =>
    new BackupRepository(app.db).restore([], new Set(), [
      {
        base_currency: base,
        target_currency: target,
        rate,
        fetched_at: fetchedAt,
      },
    ])

  beforeEach(async () => {
    app = await openAppDatabase()
    stubLocalStorage()
    vi.stubGlobal('fetch', service)
    service.mockReset().mockResolvedValue(answer(TABLE))
  })

  afterEach(() => vi.unstubAllGlobals())

  it('shows the right sums after the first rates arrive', async () => {
    await importTrip()
    const { before, after } = await openBudget()

    expect(booked(before)).toBe(0)
    expect(before.skippedBookings).toHaveLength(4)
    expect(after.actual.flights).toBeCloseTo(240 * 1.4, 6)
    expect(after.actual.hotels).toBeCloseTo((480 + 220) * 1.4 + 400, 6)
    expect(booked(after)).toBeCloseTo(1716, 6)
    expect(after.remaining).toBeCloseTo(3284, 6)
    expect(after.skippedBookings).toEqual([])
    expect(after.hasStaleRates).toBe(false)
  })

  it('does not ask again on the same day', async () => {
    await importTrip()
    await openBudget()
    const { before } = await openBudget()

    expect(service).toHaveBeenCalledOnce()
    expect(booked(before)).toBeCloseTo(1716, 6)
  })

  it('replaces rates that are older than one day', async () => {
    await importTrip()
    await openBudget()
    await makeRatesOlder(2)
    service.mockResolvedValue(answer({ SGD: 1.5, JPY: 175 }))
    const { before, after } = await openBudget()

    expect(booked(before)).toBeCloseTo(1716, 6)
    expect(after.actual.flights).toBeCloseTo(360, 6)
  })

  it('uses the saved rates and their age when the service fails', async () => {
    await importTrip()
    await openBudget()
    await makeRatesOlder(12)
    service.mockRejectedValue(new Error('no signal'))
    const { after } = await openBudget()

    expect(booked(after)).toBeCloseTo(1716, 6)
    expect(after.hasStaleRates).toBe(true)
    expect(after.ratesFetchedAt).toBe(
      (await app.tables())['exchange_rate_cache'][0]['fetched_at'],
    )
  })

  it('names the booking that has no rate', async () => {
    await importTrip()
    service.mockResolvedValue(answer({ SGD: 1.4 }))
    const { after } = await openBudget()

    expect(booked(after)).toBeCloseTo(1316, 6)
    expect(after.skippedBookings).toEqual([
      {
        id: 'made-up-ryokan',
        name: 'Made-up Ryokan',
        amount: 50_000,
        currency: 'JPY',
      },
    ])
  })

  it('asks for nothing when each booking has the currency of the budget', async () => {
    await importTrip((name, text) =>
      addYenAndBudget(name, text).replaceAll(
        /cost_currency: \w+/g,
        'cost_currency: SGD',
      ),
    )
    const { after } = await openBudget()

    expect(service).not.toHaveBeenCalled()
    expect(booked(after)).toBe(50_940)
    expect(after.ratesFetchedAt).toBeNull()
  })

  it('updates the trip that the person opens while the rates load', async () => {
    await importTrip()
    const slug = 'second-trip'
    await importTrip((name, text) =>
      addYenAndBudget(name, text)
        .replaceAll(TRIP, slug)
        .replace(/^( {2}- id: )/gm, `$1${slug}-`)
        .replace(/^( {6}- )(?=[a-z-]+$)/gm, `$1${slug}-`),
    )
    let send = (_response: Response): void => undefined
    service.mockReturnValue(
      new Promise<Response>((resolve) => {
        send = resolve
      }),
    )
    const store = createBudgetStore({ db: app.db })
    await store.loadForTrip(TRIP)
    const update = store.updateRates(TRIP)
    await vi.waitFor(() => expect(service).toHaveBeenCalled())
    await store.loadForTrip(slug)
    expect(booked(store.summary.value!)).toBe(0)

    send(answer(TABLE))
    await update

    expect(store.plan.value?.trip_id).toBe(slug)
    expect(booked(store.summary.value!)).toBeCloseTo(1716, 6)
  })

  it('shows the trip that the person opened last', async () => {
    await importTrip()
    const store = createBudgetStore({ db: app.db })

    await Promise.all([
      store.loadForTrip(TRIP),
      store.loadForTrip('trip-without-budget'),
    ])

    expect(store.plan.value).toBeNull()
    expect(store.summary.value?.total).toBe(0)
    expect(store.loading.value).toBe(false)
  })

  it('reads old codes in small letters and does not change the trip', async () => {
    await importTrip((name, text) =>
      addYenAndBudget(name, text)
        .replaceAll('cost_currency: EUR', 'cost_currency: eur')
        .replace('cost_currency: JPY', 'cost_currency: jpy'),
    )
    const savedBefore = (await app.tables())['bookings']
    expect(savedBefore.map((row) => row['cost_currency'])).toContain('eur')

    const { after } = await openBudget()

    expect(booked(after)).toBeCloseTo(1716, 6)
    expect((await app.tables())['bookings']).toEqual(savedBefore)
  })

  it('asks for nothing when the own currency has small letters', async () => {
    await importTrip((name, text) =>
      addYenAndBudget(name, text).replaceAll(
        /cost_currency: \w+/g,
        'cost_currency: sgd',
      ),
    )
    const { after } = await openBudget()

    expect(service).not.toHaveBeenCalled()
    expect(booked(after)).toBe(50_940)
  })

  it('names a booking with a code that does not exist', async () => {
    await importTrip((name, text) =>
      addYenAndBudget(name, text).replace(
        'cost_currency: JPY',
        'cost_currency: eux',
      ),
    )
    const { after } = await openBudget()

    expect(booked(after)).toBeCloseTo(1316, 6)
    expect(after.skippedBookings).toMatchObject([
      { name: 'Made-up Ryokan', amount: 50_000, currency: 'EUX' },
    ])
  })

  describe('after a restore of a backup', () => {
    it('ignores an old direct pair', async () => {
      await importTrip((name, text) =>
        addYenAndBudget(name, text)
          .replace('home_currency: SGD\n  total', 'home_currency: JPY\n  total')
          .replaceAll(/cost_currency: \w+/g, 'cost_currency: SGD')
          .replaceAll(/cost_amount: \d+/g, 'cost_amount: 20'),
      )
      await restoreRate('SGD', 'JPY', 100, daysAgo(20))
      const { before, after } = await openBudget()

      // Four bookings of SGD 20 are SGD 80, and SGD 1.40 are JPY 175.
      expect(booked(before)).toBe(0)
      expect(booked(after)).toBeCloseTo(10_000, 6)
      expect(after.hasStaleRates).toBe(false)
    })

    it('gets a full table when the backup brought one new rate', async () => {
      await importTrip()
      await restoreRate('EUR', 'JPY', 175, new Date().toISOString())
      const { before, after } = await openBudget()

      expect(before.skippedBookings).toHaveLength(4)
      expect(service).toHaveBeenCalledOnce()
      expect(booked(after)).toBeCloseTo(1716, 6)
      expect(after.skippedBookings).toEqual([])
    })

    it('gets a full table when a person wiped the database before', async () => {
      await importTrip()
      await openBudget()
      await app.db.execute('DELETE FROM exchange_rate_cache')
      await restoreRate('EUR', 'JPY', 175, new Date().toISOString())
      const { after } = await openBudget()

      expect(service).toHaveBeenCalledTimes(2)
      expect(booked(after)).toBeCloseTo(1716, 6)
    })
  })

  it('does not ask at each opening for a code that does not exist', async () => {
    await importTrip((name, text) =>
      addYenAndBudget(name, text).replace(
        'cost_currency: JPY',
        'cost_currency: EUX',
      ),
    )
    for (let opening = 0; opening < 3; opening += 1) await openBudget()

    expect(service).toHaveBeenCalledOnce()
  })

  describe('in the budget form', () => {
    const withoutBudget = (_name: string, text: string): string => text
    const FORM = {
      tripId: TRIP,
      homeCurrency: 'SGD',
      totalAmount: 5000,
      allocations: { food: 50_000, hotels: 700, activities: 33.33 },
      allocationCurrencies: { food: 'JPY', hotels: 'SGD', activities: 'EUR' },
    }
    const savedAmounts = async () =>
      Object.fromEntries(
        (await app.tables())['budget_categories'].map((row) => [
          String(row['category']),
          [row['allocated_amount'], row['currency']],
        ]),
      )

    it('saves each amount in the currency of the budget', async () => {
      await importTrip(withoutBudget)
      const store = createBudgetStore({ db: app.db })
      await store.createPlan(FORM)

      // 50,000 yen are SGD 400, and 33.33 euros are SGD 46.662.
      expect(await savedAmounts()).toEqual({
        flights: [0, 'SGD'],
        hotels: [700, 'SGD'],
        food: [400, 'SGD'],
        activities: [46.66, 'SGD'],
        misc: [0, 'SGD'],
      })
      expect(store.summary.value?.allocated.food).toBe(400)
    })

    it('says what to do and saves nothing without a rate', async () => {
      await importTrip(withoutBudget)
      service.mockRejectedValue(new Error('no signal'))
      const store = createBudgetStore({ db: app.db })

      await expect(store.createPlan(FORM)).rejects.toThrow()

      expect(store.error.value).toBe(
        'Tabiki has no exchange rate for JPY. Write the amount in SGD, or try again with a signal.',
      )
      expect((await app.tables())['budget_plans']).toEqual([])
      expect(await savedAmounts()).toEqual({})
    })

    it('asks for no rate when each amount has the same currency', async () => {
      await importTrip(withoutBudget)
      await createBudgetStore({ db: app.db }).createPlan({
        ...FORM,
        allocationCurrencies: { food: 'SGD', hotels: 'SGD', activities: 'SGD' },
      })

      expect(service).not.toHaveBeenCalled()
      expect((await savedAmounts())['food']).toEqual([50_000, 'SGD'])
    })
  })
})
