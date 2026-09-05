import { describe, expect, it, vi } from 'vitest'
import { OverpassClient } from '@/domains/map/services/OverpassClient'

describe('OverpassClient', () => {
  it('builds bbox text/category queries and returns candidate pins', async () => {
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? init.body : ''
      const query = new URLSearchParams(body).get('data') ?? ''
      expect(query).toContain(
        'node["amenity"~"restaurant|cafe|bar|fast_food|food_court|biergarten",i]',
      )
      expect(query).toContain('["name"~".*ramen.*",i]')

      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            elements: [
              {
                type: 'node',
                id: 42,
                lat: 35.1,
                lon: 139.1,
                tags: {
                  name: 'Ramen House',
                  amenity: 'restaurant',
                  'addr:city': 'Tokyo',
                },
              },
            ],
          }),
      } as Response)
    })

    const client = new OverpassClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      baseUrl: 'https://overpass.example/interpreter',
    })

    const results = await client.search({
      bbox: [139, 35, 140, 36],
      query: 'ramen',
      categories: ['food'],
      limit: 10,
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      id: 'osm:node/42',
      location: {
        lat: 35.1,
        lng: 139.1,
        name: 'Ramen House',
        address: 'Tokyo',
        place_id: 'osm:node/42',
      },
      category: 'restaurant',
      source: 'osm',
      matched_by: 'both',
    })
  })

  it('skips unknown categories instead of building freeform selectors', async () => {
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? init.body : ''
      const query = new URLSearchParams(body).get('data') ?? ''
      // Unknown category must not appear as a freeform key selector
      expect(query).not.toContain('"unknown_category"')
      expect(query).not.toContain('"malicious\\"inject"')

      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ elements: [] }),
      } as Response)
    })

    const client = new OverpassClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      baseUrl: 'https://overpass.example/interpreter',
    })

    // Passes a known category (food) and two unknown ones; only food selectors must appear
    const results = await client.search({
      bbox: [139, 35, 140, 36],
      categories: ['food', 'unknown_category', 'malicious"inject'],
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(results).toEqual([])
  })

  it('degrades gracefully when fetch fails', async () => {
    const client = new OverpassClient({
      fetchImpl: vi.fn(() =>
        Promise.reject(new Error('offline')),
      ) as unknown as typeof fetch,
    })

    await expect(
      client.search({
        bbox: [0, 0, 1, 1],
        query: 'museum',
      }),
    ).resolves.toEqual([])
    expect(client.lastError).toContain('offline')
  })
})
