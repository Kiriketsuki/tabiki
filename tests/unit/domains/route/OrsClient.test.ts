import { describe, expect, it, vi } from 'vitest'
import { OrsClient } from '@/domains/route/services/OrsClient'

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  })
}

describe('OrsClient', () => {
  it('requests GeoJSON directions and parses the summary', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        features: [
          {
            geometry: {
              type: 'LineString',
              coordinates: [
                [139.7454, 35.6586],
                [139.7044, 35.6932],
              ],
            },
            properties: {
              summary: {
                distance: 5200,
                duration: 900,
              },
            },
          },
        ],
      }),
    )

    const client = new OrsClient({
      apiKey: 'test-key',
      fetchImpl,
      minIntervalMs: 0,
    })

    const result = await client.directions({
      from: { lat: 35.6586, lng: 139.7454 },
      to: { lat: 35.6932, lng: 139.7044 },
      mode: 'walk',
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    const [url, init] = fetchImpl.mock.calls[0]
    expect(String(url)).toContain('/v2/directions/foot-walking/geojson')
    expect(init.headers.Authorization).toBe('test-key')
    expect(result.distance_m).toBe(5200)
    expect(result.duration_s).toBe(900)
    expect(result.geometry.coordinates).toHaveLength(2)
  })

  it('geocodes a query and returns the first feature', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        features: [
          {
            geometry: {
              coordinates: [139.7006, 35.6597],
            },
            properties: {
              name: 'Shibuya Crossing',
              label: 'Shibuya Crossing, Tokyo, Japan',
              gid: 'whosonfirst:locality:123',
            },
          },
        ],
      }),
    )

    const client = new OrsClient({
      apiKey: 'test-key',
      fetchImpl,
      minIntervalMs: 0,
    })

    const result = await client.geocodeSearch('Shibuya Crossing', {
      lat: 35.6762,
      lng: 139.6503,
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    const [url, init] = fetchImpl.mock.calls[0]
    expect(String(url)).toContain('/geocode/search')
    expect(String(url)).toContain('text=Shibuya+Crossing')
    expect(String(url)).toContain('focus.point.lon=139.6503')
    expect(String(url)).not.toContain('api_key')
    expect(init.headers.Authorization).toBe('test-key')
    expect(result).toEqual({
      name: 'Shibuya Crossing',
      address: 'Shibuya Crossing, Tokyo, Japan',
      lat: 35.6597,
      lng: 139.7006,
      place_id: 'whosonfirst:locality:123',
    })
  })

  it('throws when no API key is configured', async () => {
    const client = new OrsClient({
      apiKey: null,
      fetchImpl: vi.fn(),
      minIntervalMs: 0,
    })

    await expect(
      client.directions({
        from: { lat: 0, lng: 0 },
        to: { lat: 1, lng: 1 },
        mode: 'drive',
      }),
    ).rejects.toThrow('OpenRouteService API key is not configured')
  })
})
