import type { ExchangeRateCacheRepository } from '@/domains/budget/repositories/ExchangeRateCacheRepository'
import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'
import { browserFetch } from '@/shared/browser-fetch'
import { toCurrencyCode } from '@/shared/currency-options'
import { logger } from '@/shared/logger'

export interface CachedRate {
  base: string
  target: string
  rate: number
  fetchedAt: string
  stale: boolean
}

export interface ConversionResult {
  value: number
  stale: boolean
  missing: boolean
  /** When the app got the rate. An amount in the same currency has none. */
  fetchedAt?: string
}

const DAY_MS = 24 * 60 * 60 * 1000
const STALE_THRESHOLD_MS = 7 * DAY_MS
const TIMEOUT_MS = 10_000

/**
 * The app saves how much one euro costs in each currency, and converts through
 * the euro. The request asks for the whole table. So it tells the service
 * nothing about the trip, and a currency that the person adds later without a
 * signal has a rate too.
 */
const PIVOT = 'EUR'
const RATES_URL = `https://api.frankfurter.dev/v2/rates?base=${PIVOT}`

const isUsable = (rate: unknown): rate is number =>
  typeof rate === 'number' && Number.isFinite(rate) && rate > 0

function readTable(data: unknown): { quote: string; rate: number }[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((entry: unknown) => {
    const { base, quote, rate } = (entry ?? {}) as Record<string, unknown>
    const isRate =
      base === PIVOT &&
      typeof quote === 'string' &&
      /^[A-Z]{3}$/.test(quote) &&
      quote !== PIVOT &&
      isUsable(rate)
    return isRate ? [{ quote, rate }] : []
  })
}

export class CurrencyService {
  #running: Promise<boolean> | null = null

  constructor(
    private readonly rateRepo: ExchangeRateCacheRepository,
    private readonly fetchTable: typeof fetch = browserFetch,
  ) {}

  isStale(fetchedAt: string): boolean {
    return Date.now() - new Date(fetchedAt).getTime() > STALE_THRESHOLD_MS
  }

  async getRate(from: string, to: string): Promise<CachedRate | null> {
    const base = toCurrencyCode(from)
    const target = toCurrencyCode(to)
    const saved =
      (await this.rateRepo.findByPair(base, target)) ??
      (await this.#throughPivot(base, target))
    if (!saved || !isUsable(saved.rate)) return null
    return {
      base,
      target,
      rate: saved.rate,
      fetchedAt: saved.fetched_at,
      stale: this.isStale(saved.fetched_at),
    }
  }

  async convert(
    amount: number,
    from: string,
    to: string,
  ): Promise<ConversionResult> {
    if (toCurrencyCode(from) === toCurrencyCode(to)) {
      return { value: amount, stale: false, missing: false }
    }

    const found = await this.getRate(from, to)
    if (!found) return { value: amount, stale: false, missing: true }
    return {
      value: amount * found.rate,
      stale: found.stale,
      missing: false,
      fetchedAt: found.fetchedAt,
    }
  }

  /** The service has new rates each day. */
  async needsRefresh(): Promise<boolean> {
    const table = await this.rateRepo.findAllForBase(PIVOT)
    const newest = Math.max(
      ...table.map((row) => new Date(row.fetched_at).getTime()),
    )
    const age = Date.now() - newest
    // A phone with a wrong clock can save a time in the future.
    return !(age >= 0 && age < DAY_MS)
  }

  /**
   * Gets the table and saves it. Returns false when it changed nothing. Without
   * a signal or without a good answer, the saved rates stay.
   */
  refreshRates(): Promise<boolean> {
    this.#running ??= this.#refresh().finally(() => {
      this.#running = null
    })
    return this.#running
  }

  async #refresh(): Promise<boolean> {
    if (globalThis.navigator?.onLine === false) return false

    let data: unknown
    try {
      const response = await this.fetchTable(RATES_URL, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (!response.ok) return false
      data = await response.json()
    } catch {
      return false
    }

    const rates = readTable(data)
    if (rates.length === 0) {
      logger.error('The service for exchange rates sent no usable rate.')
      return false
    }

    const fetchedAt = new Date().toISOString()
    await this.rateRepo.saveAll(
      rates.map(({ quote, rate }) => ({
        base_currency: PIVOT,
        target_currency: quote,
        rate,
        fetched_at: fetchedAt,
      })),
    )
    return true
  }

  async #throughPivot(
    from: string,
    to: string,
  ): Promise<Pick<PersistedExchangeRateCache, 'rate' | 'fetched_at'> | null> {
    const legs = await Promise.all(
      [from, to].map((currency) => this.#pivotRate(currency)),
    )
    const [fromLeg, toLeg] = legs
    if (!fromLeg || !toLeg) return null
    const times = legs.flatMap((leg) => leg?.fetched_at ?? []).sort()
    return { rate: toLeg.rate / fromLeg.rate, fetched_at: times[0] }
  }

  async #pivotRate(
    currency: string,
  ): Promise<{ rate: number; fetched_at?: string } | null> {
    if (currency === PIVOT) return { rate: 1 }
    return this.rateRepo.findByPair(PIVOT, currency)
  }
}
