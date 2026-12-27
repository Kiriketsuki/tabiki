import { browserFetch } from '@/shared/browser-fetch'
import type { RouteGeometryLineString } from '@/domains/route/models/persisted'
import type { Coordinates } from '@/domains/route/services/HaversineService'

export type OrsRouteMode = 'walk' | 'drive' | 'cycle'

export interface OrsDirectionsResult {
  readonly distance_m: number
  readonly duration_s: number
  readonly geometry: RouteGeometryLineString
}

export interface OrsGeocodeResult {
  readonly name: string
  readonly address?: string
  readonly lat: number
  readonly lng: number
  readonly place_id?: string
}

export interface OrsClientOptions {
  readonly apiKey?: string | null
  readonly baseUrl?: string
  readonly fetchImpl?: typeof fetch
  readonly minIntervalMs?: number
}

const MODE_TO_PROFILE: Record<OrsRouteMode, string> = {
  walk: 'foot-walking',
  drive: 'driving-car',
  cycle: 'cycling-regular',
}

export class OrsClient {
  readonly #apiKey: string | null
  readonly #baseUrl: string
  readonly #fetchImpl: typeof fetch
  readonly #minIntervalMs: number
  #queue: Promise<void> = Promise.resolve()
  #nextRequestAt = 0

  constructor(options: OrsClientOptions = {}) {
    this.#apiKey = options.apiKey ?? import.meta.env.VITE_ORS_API_KEY ?? null
    this.#baseUrl = options.baseUrl ?? 'https://api.openrouteservice.org'
    this.#fetchImpl = options.fetchImpl ?? browserFetch
    this.#minIntervalMs = Math.max(options.minIntervalMs ?? 1600, 0)
  }

  get hasApiKey(): boolean {
    return Boolean(this.#apiKey)
  }

  async directions(params: {
    readonly from: Coordinates
    readonly to: Coordinates
    readonly mode: OrsRouteMode
  }): Promise<OrsDirectionsResult> {
    this.#assertConfigured()

    const profile = MODE_TO_PROFILE[params.mode]
    const payload = await this.#enqueue(async () => {
      const response = await this.#fetchImpl(
        `${this.#baseUrl}/v2/directions/${profile}/geojson`,
        {
          method: 'POST',
          headers: {
            Authorization: this.#apiKey as string,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            coordinates: [
              [params.from.lng, params.from.lat],
              [params.to.lng, params.to.lat],
            ],
          }),
          signal: AbortSignal.timeout(15_000),
        },
      )

      if (!response.ok) {
        throw new Error(`ORS directions failed (${response.status})`)
      }

      return response.json() as Promise<{
        readonly features?: ReadonlyArray<{
          readonly geometry?: {
            readonly type?: string
            readonly coordinates?: readonly [number, number][]
          }
          readonly properties?: {
            readonly summary?: {
              readonly distance?: number
              readonly duration?: number
            }
          }
        }>
      }>
    })

    const feature = payload.features?.[0]
    const distance = feature?.properties?.summary?.distance
    const duration = feature?.properties?.summary?.duration
    const geometry = feature?.geometry

    if (
      typeof distance !== 'number' ||
      typeof duration !== 'number' ||
      geometry?.type !== 'LineString' ||
      !Array.isArray(geometry.coordinates)
    ) {
      throw new Error('ORS directions response was missing summary geometry')
    }

    return {
      distance_m: distance,
      duration_s: duration,
      geometry: {
        type: 'LineString',
        coordinates: geometry.coordinates.map(
          (coordinate) => [coordinate[0], coordinate[1]] as const,
        ),
      },
    }
  }

  async geocodeSearch(
    text: string,
    focus?: Coordinates,
  ): Promise<OrsGeocodeResult | null> {
    this.#assertConfigured()

    const trimmed = text.trim()
    if (!trimmed) return null

    const url = new URL('/geocode/search', this.#baseUrl)
    url.searchParams.set('size', '1')
    url.searchParams.set('text', trimmed)
    if (focus) {
      url.searchParams.set('focus.point.lon', String(focus.lng))
      url.searchParams.set('focus.point.lat', String(focus.lat))
    }

    const payload = await this.#enqueue(async () => {
      const response = await this.#fetchImpl(url, {
        method: 'GET',
        headers: {
          Authorization: this.#apiKey as string,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15_000),
      })

      if (!response.ok) {
        throw new Error(`ORS geocoding failed (${response.status})`)
      }

      return response.json() as Promise<{
        readonly features?: ReadonlyArray<{
          readonly geometry?: {
            readonly coordinates?: readonly [number, number]
          }
          readonly properties?: {
            readonly name?: string
            readonly label?: string
            readonly gid?: string
            readonly id?: string
          }
        }>
      }>
    })

    const feature = payload.features?.[0]
    const coordinates = feature?.geometry?.coordinates
    if (!coordinates || coordinates.length < 2) {
      return null
    }

    return {
      name: feature?.properties?.name?.trim() || trimmed,
      address: feature?.properties?.label?.trim() || undefined,
      lat: coordinates[1],
      lng: coordinates[0],
      place_id: feature?.properties?.gid ?? feature?.properties?.id,
    }
  }

  async #enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(async () => {
      const now = Date.now()
      const waitMs = Math.max(this.#nextRequestAt - now, 0)
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs))
      }

      try {
        const result = await work()
        return result
      } finally {
        this.#nextRequestAt = Date.now() + this.#minIntervalMs
      }
    })

    this.#queue = run.then(
      () => undefined,
      () => undefined,
    )

    return run
  }

  #assertConfigured(): void {
    if (!this.#apiKey) {
      throw new Error('OpenRouteService API key is not configured')
    }
  }
}
