import { describe, it, expect, vi } from 'vitest'
import { CurrencyService } from '../services/CurrencyService'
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

    it('converts correctly with a fresh rate', async () => {
      const repo = makeRepo(makeRate('SGD', 'USD', 0.74, freshDate()))
      const svc = new CurrencyService(repo)
      const result = await svc.convert(100, 'SGD', 'USD')
      expect(result.value).toBeCloseTo(74)
      expect(result.stale).toBe(false)
      expect(result.missing).toBe(false)
    })

    it('converts with stale: true when rate is >7 days old', async () => {
      const repo = makeRepo(makeRate('SGD', 'USD', 0.74, staleDate()))
      const svc = new CurrencyService(repo)
      const result = await svc.convert(200, 'SGD', 'USD')
      expect(result.value).toBeCloseTo(148)
      expect(result.stale).toBe(true)
      expect(result.missing).toBe(false)
    })

    it('returns missing: true when no rate is found', async () => {
      const repo = makeRepo(null)
      const svc = new CurrencyService(repo)
      const result = await svc.convert(50, 'SGD', 'JPY')
      expect(result.missing).toBe(true)
      expect(result.stale).toBe(false)
    })
  })

  describe('refreshRates()', () => {
    it('parses a valid Frankfurter response and calls upsert for each rate', async () => {
      const repo = makeRepo()
      const svc = new CurrencyService(repo)

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({
          base: 'SGD',
          rates: { USD: 0.74, JPY: 110.5, EUR: 0.68 },
        }),
      })
      vi.stubGlobal('fetch', mockFetch)

      await svc.refreshRates('SGD')

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(repo.upsert)).toHaveBeenCalledTimes(3)
      const calls = (repo.upsert as ReturnType<typeof vi.fn>).mock.calls
      const targets = calls.map(
        (c: unknown[]) => (c[0] as PersistedExchangeRateCache).target_currency,
      )
      expect(targets).toContain('USD')
      expect(targets).toContain('JPY')
      expect(targets).toContain('EUR')

      vi.unstubAllGlobals()
    })

    it('silently ignores network failures', async () => {
      const repo = makeRepo()
      const svc = new CurrencyService(repo)

      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new Error('network error')),
      )

      await expect(svc.refreshRates('SGD')).resolves.toBeUndefined()
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(repo.upsert)).not.toHaveBeenCalled()

      vi.unstubAllGlobals()
    })

    it('silently ignores invalid response shapes (missing rates)', async () => {
      const repo = makeRepo()
      const svc = new CurrencyService(repo)

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: vi.fn().mockResolvedValue({ base: 'SGD' }),
        }),
      )

      await expect(svc.refreshRates('SGD')).resolves.toBeUndefined()
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(repo.upsert)).not.toHaveBeenCalled()

      vi.unstubAllGlobals()
    })

    it('silently ignores non-object response shapes', async () => {
      const repo = makeRepo()
      const svc = new CurrencyService(repo)

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: vi.fn().mockResolvedValue('invalid'),
        }),
      )

      await expect(svc.refreshRates('SGD')).resolves.toBeUndefined()
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(vi.mocked(repo.upsert)).not.toHaveBeenCalled()

      vi.unstubAllGlobals()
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
