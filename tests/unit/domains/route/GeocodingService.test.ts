import { describe, expect, it, vi } from 'vitest'
import { GeocodingService } from '@/domains/route/services/GeocodingService'

describe('GeocodingService', () => {
  it('builds a combined query from location name and address', () => {
    const service = new GeocodingService({
      geocodeSearch: vi.fn(),
    })

    expect(
      service.buildQuery({
        id: 'item-1',
        day_id: 'day-1',
        type: 'activity',
        name: 'Meiji Shrine',
        sort_order: 0,
        location: {
          name: 'Meiji Shrine',
          address: '1-1 Yoyogikamizonocho, Shibuya',
        },
      }),
    ).toBe('Meiji Shrine, 1-1 Yoyogikamizonocho, Shibuya')
  })

  it('looks for a stop at 0, 0, because nobody knows its place', () => {
    const service = new GeocodingService({ geocodeSearch: vi.fn() })
    const stopAt = (lat: number, lng: number) => ({
      id: 'item-1',
      day_id: 'day-1',
      type: 'activity' as const,
      name: 'Crossing',
      sort_order: 0,
      location: { name: 'Shibuya Crossing', lat, lng },
    })
    expect(service.needsGeocoding(stopAt(0, 0))).toBe(true)
    expect(service.needsGeocoding(stopAt(0, 32.5))).toBe(false)
  })

  it('geocodes an item and preserves the existing location label', async () => {
    const geocodeSearch = vi.fn().mockResolvedValue({
      name: 'Shibuya Crossing',
      address: 'Shibuya Crossing, Tokyo',
      lat: 35.6597,
      lng: 139.7006,
      place_id: 'gid:1',
    })
    const service = new GeocodingService({ geocodeSearch })

    const result = await service.geocodeItem({
      id: 'item-1',
      day_id: 'day-1',
      type: 'activity',
      name: 'Crossing',
      sort_order: 0,
      location: {
        name: 'Shibuya Crossing',
      },
    })

    expect(geocodeSearch).toHaveBeenCalledWith('Shibuya Crossing', undefined)
    expect(result).toEqual({
      name: 'Shibuya Crossing',
      address: 'Shibuya Crossing, Tokyo',
      lat: 35.6597,
      lng: 139.7006,
      place_id: 'gid:1',
    })
  })
})
