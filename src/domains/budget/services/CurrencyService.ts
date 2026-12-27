import type { ExchangeRateCacheRepository } from '@/domains/budget/repositories/ExchangeRateCacheRepository'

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
}

const STALE_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000

export class CurrencyService {
  constructor(private readonly rateRepo: ExchangeRateCacheRepository) {}

  isStale(fetchedAt: string): boolean {
    return Date.now() - new Date(fetchedAt).getTime() > STALE_THRESHOLD_MS
  }

  async getRate(base: string, target: string): Promise<CachedRate | null> {
    const cached = await this.rateRepo.findByPair(base, target)
    if (!cached) return null
    return {
      base: cached.base_currency,
      target: cached.target_currency,
      rate: cached.rate,
      fetchedAt: cached.fetched_at,
      stale: this.isStale(cached.fetched_at),
    }
  }

  async convert(
    amount: number,
    from: string,
    to: string,
  ): Promise<ConversionResult> {
    if (from === to) {
      return { value: amount, stale: false, missing: false }
    }

    const cached = await this.rateRepo.findByPair(from, to)
    if (!cached) {
      return { value: amount, stale: false, missing: true }
    }

    const stale = this.isStale(cached.fetched_at)
    return { value: amount * cached.rate, stale, missing: false }
  }

  async refreshRates(base: string): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return

    let data: unknown
    try {
      const response = await fetch(
        `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`,
      )
      if (!response.ok) return
      data = await response.json()
    } catch {
      return
    }

    if (
      typeof data !== 'object' ||
      data === null ||
      typeof (data as Record<string, unknown>)['base'] !== 'string' ||
      typeof (data as Record<string, unknown>)['rates'] !== 'object' ||
      (data as Record<string, unknown>)['rates'] === null
    ) {
      console.warn(
        '[CurrencyService] refreshRates: invalid response shape',
        data,
      )
      return
    }

    const rates = (data as Record<string, unknown>)['rates'] as Record<
      string,
      unknown
    >
    const fetchedAt = new Date().toISOString()

    for (const [target, rate] of Object.entries(rates)) {
      if (typeof rate !== 'number') {
        console.warn(
          `[CurrencyService] refreshRates: non-numeric rate for ${target}`,
          rate,
        )
        continue
      }
      await this.rateRepo.upsert({
        base_currency: base,
        target_currency: target,
        rate,
        fetched_at: fetchedAt,
      })
    }
  }
}
