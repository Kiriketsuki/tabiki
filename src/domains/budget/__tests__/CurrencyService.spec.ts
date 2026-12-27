import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'
import { CurrencyService } from '../services/CurrencyService'
import { saveLastTableTime } from '../services/last-rate-table'
import type { ExchangeRateCacheRepository } from '../repositories/ExchangeRateCacheRepository'
import type { PersistedExchangeRateCache } from '../models/persisted'

function makeRate(
  base: string,
  target: string,
  rate: number,
  fetchedAt: string,
): PersistedExchangeRateCache {
  return {
    base_currency: base,
    target_currency: target,
    rate,
    fetched_at: fetchedAt,
  }
}

function freshDate(): string {
  return new Date().toISOString()
}

function staleDate(): string {
  const d = new Date()
  d.setDate(d.getDate() - 8)
  return d.toISOString()
}

function makeRepo(
  findByPairResult: PersistedExchangeRateCache | null = null,
): ExchangeRateCacheRepository {
  return {
    findByPair: vi.fn().mockResolvedValue(findByPairResult),
    upsert: vi.fn().mockResolvedValue(undefined),
    findAllForBase: vi.fn().mockResolvedValue([]),
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    tableName: 'exchange_rate_cache',
    db: {} as never,
  } as unknown as ExchangeRateCacheRepository
}

describe('CurrencyService', () => {
  describe('convert()', () => {
    it('returns 1:1 for same currency without calling repo', async () => {
      const repo = makeRepo()
      const svc = new CurrencyService(repo)
      const result = await svc.convert(100, 'SGD', 'SGD')
      expect(result).toEqual({ value: 100, stale: false, missing: false })
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(repo.findByPair)).not.toHaveBeenCalled()
    })

    it('returns missing: true when no rate is found', async () => {
      const repo = makeRepo(null)
      const svc = new CurrencyService(repo)
      const result = await svc.convert(50, 'SGD', 'JPY')
      expect(result.missing).toBe(true)
      expect(result.stale).toBe(false)
    })
  })

  describe('convert() through the euro', () => {
    // One euro in each currency, as the service sends it.
    const TABLE: Record<string, number> = { SGD: 1.4, JPY: 175 }
    const makeTable = (dates: Record<string, string> = {}) => {
      const repo = makeRepo()
      repo.findByPair = vi.fn((base: string, target: string) =>
        Promise.resolve(
          base === 'EUR' && TABLE[target]
            ? makeRate(
                base,
                target,
                TABLE[target],
                dates[target] ?? freshDate(),
              )
            : null,
        ),
      )
      return new CurrencyService(repo)
    }

    it.each([
      [240, 'EUR', 'SGD', 336],
      [50_000, 'JPY', 'SGD', 400],
      [400, 'SGD', 'JPY', 50_000],
      [336, 'SGD', 'EUR', 240],
      [50_000, ' jpy ', 'SGD', 400],
    ])('converts %d %s into %s', async (amount, from, to, expected) => {
      const result = await makeTable().convert(amount, from, to)

      expect(result.value).toBeCloseTo(expected, 6)
      expect(result.missing).toBe(false)
    })

    it('has no rate for an unknown currency', async () => {
      const result = await makeTable().convert(10, 'XXX', 'SGD')

      expect(result.missing).toBe(true)
    })

    it.each([0, -1, Number.NaN])(
      'has no rate when the saved one is %d',
      async (broken) => {
        const repo = makeRepo(makeRate('EUR', 'JPY', broken, freshDate()))
        const service = new CurrencyService(repo)

        expect((await service.convert(1, 'JPY', 'EUR')).missing).toBe(true)
      },
    )

    it('takes the age of the oldest rate that it uses', async () => {
      const old = staleDate()
      const result = await makeTable({ JPY: old }).convert(1, 'JPY', 'SGD')

      expect(result.fetchedAt).toBe(old)
      expect(result.stale).toBe(true)
    })
  })

  describe('needsRefresh()', () => {
    const HOUR = 60 * 60 * 1000
    const hoursAgo = (hours: number): string =>
      new Date(Date.now() - hours * HOUR).toISOString()

    beforeEach(() => stubLocalStorage())
    afterEach(() => vi.unstubAllGlobals())

    it.each<[string, number | null, number[], boolean]>([
      ['no table so far', null, [], true],
      ['one new rate from a backup', null, [0], true],
      ['a table from one hour ago', 1, [1, 1], false],
      ['a table from 25 hours ago', 25, [25, 25], true],
      ['a table and a newer rate from a backup', 1, [0, 1], false],
      ['a table that a person wiped', 1, [0], true],
      ['a time in the future', -48, [-48], true],
    ])('with %s', async (_name, table, rates, expected) => {
      vi.useFakeTimers({ now: new Date('2026-12-27T12:00:00Z') })
      if (table !== null) saveLastTableTime(hoursAgo(table))
      const repo = makeRepo()
      repo.findAllForBase = vi
        .fn()
        .mockResolvedValue(
          rates.map((age) => makeRate('EUR', 'SGD', 1.4, hoursAgo(age))),
        )

      expect(await new CurrencyService(repo).needsRefresh()).toBe(expected)
      vi.useRealTimers()
    })
  })

  describe('refreshRates()', () => {
    const answer = (body: unknown, ok = true) =>
      vi.fn<typeof fetch>().mockResolvedValue({
        ok,
        json: () => Promise.resolve(body),
      } as Response)
    const rate = (quote: unknown, value: unknown, base = 'EUR') => ({
      date: '2026-12-24',
      base,
      quote,
      rate: value,
    })
    const setUp = (request: typeof fetch) => {
      const repo = makeRepo()
      const saveAll = vi.fn().mockResolvedValue(undefined)
      repo.saveAll = saveAll
      return { service: new CurrencyService(repo, request), saveAll }
    }

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('saves the whole table in one step', async () => {
      const { service, saveAll } = setUp(
        answer([rate('JPY', 173.23), rate('SGD', 1.3898)]),
      )

      expect(await service.refreshRates()).toBe(true)

      expect(saveAll).toHaveBeenCalledOnce()
      expect(saveAll.mock.calls[0][0]).toMatchObject([
        { base_currency: 'EUR', target_currency: 'JPY', rate: 173.23 },
        { base_currency: 'EUR', target_currency: 'SGD', rate: 1.3898 },
      ])
    })

    it('tells the service nothing about the trip', async () => {
      const request = answer([rate('SGD', 1.4)])
      await setUp(request).service.refreshRates()

      const [url, options] = request.mock.calls[0]
      expect(url).toBe('https://api.frankfurter.dev/v2/rates?base=EUR')
      expect(options).toMatchObject({
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      expect(options?.body).toBeUndefined()
    })

    it('leaves out each entry that is not a usable rate', async () => {
      const { service, saveAll } = setUp(
        answer([
          rate('SGD', 1.4),
          rate('USDC', 1.07),
          rate('EUR', 1),
          rate('JPY', 0),
          rate('KRW', '1429'),
          rate('GBP', 0.83, 'USD'),
          null,
        ]),
      )
      await service.refreshRates()

      expect(saveAll.mock.calls[0][0]).toMatchObject([
        { target_currency: 'SGD' },
      ])
    })

    // Each test needs its own mock, because `restoreAllMocks` clears it.
    it.each<[string, () => typeof fetch]>([
      ['a network failure', () => vi.fn().mockRejectedValue(new Error('off'))],
      ['an error answer', () => answer([rate('SGD', 1.4)], false)],
      ['another shape', () => answer({ base: 'EUR', rates: { SGD: 1.4 } })],
      ['an empty table', () => answer([])],
    ])('keeps the saved rates after %s', async (_name, makeRequest) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const request = makeRequest()
      const { service, saveAll } = setUp(request)

      expect(await service.refreshRates()).toBe(false)
      expect(request).toHaveBeenCalledOnce()
      expect(saveAll).not.toHaveBeenCalled()
    })

    it('asks for nothing without a signal', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const request = answer([rate('SGD', 1.4)])

      expect(await setUp(request).service.refreshRates()).toBe(false)
      expect(request).not.toHaveBeenCalled()
    })

    it('sends one request when two screens ask at once', async () => {
      const request = answer([rate('SGD', 1.4)])
      const { service } = setUp(request)

      await Promise.all([service.refreshRates(), service.refreshRates()])

      expect(request).toHaveBeenCalledOnce()
    })
  })

  describe('isStale()', () => {
    it('returns false for a fresh date', () => {
      const svc = new CurrencyService(makeRepo())
      expect(svc.isStale(freshDate())).toBe(false)
    })

    it('returns true for a date >7 days ago', () => {
      const svc = new CurrencyService(makeRepo())
      expect(svc.isStale(staleDate())).toBe(true)
    })
  })
})
