import { describe, expect, it, vi } from 'vitest'
import type { PersistedPin } from '@/domains/map/models/persisted'
import { FoursquarePoiSource } from '@/domains/map/services/FoursquarePoiSource'

const basePin: PersistedPin = {
  id: 'poi:trip-1:osm:node/1',
  trip_id: 'trip-1',
  source: 'poi',
  day_id: null,
  sort_order: null,
  location: {
    lat: 35.1,
    lng: 139.1,
    name: 'Ramen House',
  },
  poi_data: null,
  created_at: '2026-04-09T00:00:00.000Z',
  updated_at: '2026-04-09T00:00:00.000Z',
}

describe('FoursquarePoiSource', () => {
  it('enriches a pin and fetches up to three tips', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            results: [
              {
                fsq_id: 'fsq-1',
                name: 'Ramen House',
                categories: [
                  {
                    id: 100,
                    name: 'Restaurant',
                    icon: {
                      prefix: 'https://example.com/category/',
                      suffix: '.png',
                    },
                  },
                ],
                rating: 8.7,
                price: 2,
                hours: {
                  open_now: true,
                  display: ['Open now'],
                },
                photos: [
                  {
                    prefix: 'https://example.com/photo/',
                    suffix: '.jpg',
                    width: 320,
                    height: 240,
                  },
                ],
              },
            ],
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            results: [
              {
                id: 'tip-1',
                text: 'Best broth in town',
                created_at: '2026-04-01',
              },
              { id: 'tip-2', text: 'Queue early', created_at: '2026-04-02' },
              { id: 'tip-3', text: 'Great gyoza', created_at: '2026-04-03' },
              { id: 'tip-4', text: 'Extra tip', created_at: '2026-04-04' },
            ],
          }),
      })

    const source = new FoursquarePoiSource({
      apiKey: 'fsq-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      baseUrl: 'https://api.foursquare.com/v3',
    })

    const enrichment = await source.fetchEnrichment(basePin, 'Ramen House')

    expect(enrichment).toMatchObject({
      fsq_id: 'fsq-1',
      name: 'Ramen House',
      rating: 8.7,
      price: 2,
      photo_url: 'https://example.com/photo/320x240.jpg',
      tips_count: 3,
    })
    expect(enrichment?.tips).toHaveLength(3)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('returns cached pin data when the api key is missing or offline', async () => {
    const source = new FoursquarePoiSource({
      apiKey: null,
      fetchImpl: vi.fn() as unknown as typeof fetch,
    })

    const cachedPin: PersistedPin = {
      ...basePin,
      poi_data: {
        fsq_id: 'fsq-cached',
        name: 'Cached Ramen',
        categories: [],
        fetched_at: '2026-04-08T00:00:00.000Z',
      },
    }

    await expect(
      source.fetchEnrichment(basePin, 'Ramen House'),
    ).resolves.toBeNull()
    await expect(
      source.fetchEnrichment(cachedPin, 'Cached Ramen'),
    ).resolves.toEqual(cachedPin.poi_data)
  })
})
