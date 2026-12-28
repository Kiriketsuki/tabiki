import { readFileSync } from 'node:fs'
import { placeNumbers } from '@/domains/map/utils/stop-layout'
import { parseDay } from '@/lib/trkip-format'
import { mapItem } from '@/domains/trip-data/mappers/item-mapper'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import {
  useMarkerLayer,
  buildMarkerCollection,
} from '@/domains/map/composables/use-marker-layer'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { Map as MapLibreMap } from 'maplibre-gl'

class FakeGeoJSONSource {
  data: unknown

  constructor(data: unknown) {
    this.data = data
  }

  setData = vi.fn((data: unknown) => {
    this.data = data
  })

  setClusterOptions = vi.fn()
  getClusterExpansionZoom = vi.fn(() => Promise.resolve(12))
}

class FakeMap {
  private readonly sources = new Map<string, FakeGeoJSONSource>()
  private readonly layers = new Set<string>()
  private readonly handlers = new Map<string, Array<(event: unknown) => void>>()

  readonly addSource = vi.fn((id: string, spec: { data: unknown }) => {
    this.sources.set(id, new FakeGeoJSONSource(spec.data))
  })

  readonly addLayer = vi.fn((layer: { id: string }) => {
    this.layers.add(layer.id)
  })

  readonly removeLayer = vi.fn((id: string) => {
    this.layers.delete(id)
  })

  readonly removeSource = vi.fn((id: string) => {
    this.sources.delete(id)
  })

  readonly getSource = vi.fn((id: string) => this.sources.get(id))
  readonly getLayer = vi.fn((id: string) =>
    this.layers.has(id) ? { id } : undefined,
  )
  readonly getCanvas = () => ({ clientWidth: 350, clientHeight: 250 })
  readonly getContainer = () => document.createElement('div')
  readonly getPadding = () => ({ bottom: 0 })
  readonly getZoom = () => 11
  readonly project = ([lng, lat]: [number, number]) => ({
    x: 175 + (lng + 9.13) * 2400,
    y: 125 - (lat - 38.72) * 3000,
  })
  readonly unproject = ([x, y]: [number, number]) => ({
    toArray: () => [(x - 175) / 2400 - 9.13, 38.72 - (y - 125) / 3000],
  })
  readonly easeTo = vi.fn()
  readonly setFeatureState = vi.fn()
  readonly removeFeatureState = vi.fn()
  readonly off = vi.fn(
    (event: string, layerIds: string[], handler: (event: unknown) => void) => {
      if (!Array.isArray(layerIds)) return
      for (const id of layerIds) {
        const key = `${event}:${id}`
        this.handlers.set(
          key,
          (this.handlers.get(key) ?? []).filter(
            (candidate) => candidate !== handler,
          ),
        )
      }
    },
  )
  readonly on = vi.fn(
    (event: string, layerIds: string[], handler: (event: unknown) => void) => {
      if (!Array.isArray(layerIds)) return
      for (const id of layerIds) {
        const key = `${event}:${id}`
        this.handlers.set(key, [...(this.handlers.get(key) ?? []), handler])
      }
    },
  )

  trigger(event: string, layerId: string, payload: unknown): void {
    for (const handler of this.handlers.get(`${event}:${layerId}`) ?? []) {
      handler(payload)
    }
  }
}

const days: PersistedDay[] = [
  {
    id: 'day-1',
    trip_id: 'japan-2026',
    format_version: '1.0',
    date: '2026-04-01',
    day_number: 1,
    title: 'Tokyo',
    body: '',
  },
  {
    id: 'day-2',
    trip_id: 'japan-2026',
    format_version: '1.0',
    date: '2026-04-02',
    day_number: 2,
    title: 'Kyoto',
    body: '',
  },
]

const items: PersistedItem[] = [
  {
    id: 'item-1',
    day_id: 'day-1',
    type: 'activity',
    name: 'Senso-ji',
    category: 'sightseeing',
    sort_order: 0,
    location: {
      name: 'Senso-ji Temple',
      address: '2-3-1 Asakusa',
      lat: 35.7148,
      lng: 139.7967,
    },
  },
  {
    id: 'item-2',
    day_id: 'day-2',
    type: 'meal',
    name: 'Nishiki Market Lunch',
    category: 'food',
    sort_order: 1,
    location: {
      name: 'Nishiki Market',
      address: 'Nakagyo Ward, Kyoto',
      lat: 35.0049,
      lng: 135.7667,
      place_id: 'place-1',
    },
  },
]

function sample(day: number) {
  const { data } = parseDay(
    readFileSync(`tests/fixtures/portugal-sample/day-${day}.trkip`, 'utf8'),
  )
  if (!data) throw new Error('The sample did not parse')
  return data.items.map((item, index) => mapItem(item, 'day-4', index))
}

function closeStops(count: number) {
  return [...sample(4), ...sample(3), ...sample(5)]
    .slice(0, count)
    .map((item, index) => ({
      ...item,
      sort_order: index,
      time_start: undefined,
      // Even the far corners of this block are under 300 m apart.
      location: {
        name: item.name,
        lng: -9.13 + (index % 3) * 0.0009,
        lat: 38.72 + Math.floor(index / 3) * 0.0004,
      },
    }))
}

describe('buildMarkerCollection', () => {
  it('numbers Day 4 in order and rings only the next stop', () => {
    const result = buildMarkerCollection({
      days,
      items: sample(4).reverse(),
      activeDayId: 'day-4',
      nextItemId: 'aquarium',
    })
    expect(
      result.features.map(({ properties: p }) => [p.order, p.itemId, p.sign]),
    ).toEqual([
      [1, 'castle', 'tabiki-past-activity'],
      [2, 'tram-ride', 'tabiki-past-transport'],
      [3, 'lunch-alfama', 'tabiki-past-meal'],
      [4, 'aquarium', 'tabiki-next-activity'],
      [5, 'tile-shop', 'tabiki-stop-shopping'],
      [6, 'last-dinner-lisbon', 'tabiki-stop-meal'],
    ])
  })
  it('keeps a number for the near stops and the next one', () => {
    const shown = buildMarkerCollection({
      days,
      items: [...sample(4), ...items],
      activeDayId: 'day-4',
      nextItemId: 'castle',
      nearItemIds: ['lunch-alfama', 'aquarium'],
      isPlain: true,
    }).features.map(({ properties: p }) => [p.itemId, p.numbered, p.sign])
    expect(shown).toEqual([
      ['castle', true, 'tabiki-next-plain'],
      ['tram-ride', false, 'tabiki-point'],
      ['lunch-alfama', true, 'tabiki-stop-plain'],
      ['aquarium', true, 'tabiki-stop-plain'],
      ['tile-shop', false, 'tabiki-point'],
      ['last-dinner-lisbon', false, 'tabiki-point'],
    ])
  })

  it('keeps a point for the other days on the wide map only', () => {
    const plan = { days, items, activeDayId: 'day-1' }
    const signs = (isPlain: boolean) =>
      buildMarkerCollection({ ...plan, isPlain }).features.map(
        ({ properties: p }) => [p.itemId, p.sign],
      )
    expect(signs(false)).toEqual([
      ['item-1', 'tabiki-stop-activity'],
      ['item-2', 'tabiki-dot'],
    ])
    expect(signs(true)).toEqual([['item-1', 'tabiki-stop-plain']])
  })

  it('puts a number without a sign on its place', () => {
    const stop = { id: 'castle', next: false, x: 60, y: 90 }
    const space = { width: 136, height: 380 }
    expect(placeNumbers([stop], space).get('castle')).toEqual({ x: 0, y: 0 })
    expect(
      placeNumbers([stop], { ...space, isPlain: true }).get('castle'),
    ).toEqual({ x: 0, y: 0 })
    // At the edge the number moves less, because it needs less room.
    const edge = { ...stop, x: 20 }
    expect(
      placeNumbers([edge], { ...space, isPlain: true }).get('castle'),
    ).toEqual({ x: 0, y: 0 })
  })

  it('raises both visits to a shared address above a two-line credit', () => {
    const stops = ['castle', 'tram-ride'].map((id) => ({
      id,
      next: false,
      x: 147,
      y: 122,
    }))
    const shifts = placeNumbers(stops, {
      width: 350,
      height: 160,
      creditHeight: 40,
    })
    const first = shifts.get('castle')!
    const second = shifts.get('tram-ride')!
    expect(Math.abs(first.x - second.x)).toBeGreaterThanOrEqual(48)
    expect(122 + Math.max(first.y, second.y) + 24).toBeLessThanOrEqual(120)
  })

  it('includes only coordinate-bearing itinerary items', () => {
    const collection = buildMarkerCollection({
      items: [
        ...items,
        {
          id: 'item-3',
          day_id: 'day-2',
          type: 'stay',
          name: 'No coordinates',
          sort_order: 2,
        },
        {
          id: 'item-4',
          day_id: 'day-2',
          type: 'stay',
          name: 'In the ocean',
          sort_order: 3,
          location: { name: 'Hotel', lat: 0, lng: 0 },
        },
      ],
      days,
      activeDayId: null,
    })

    expect(collection.features).toHaveLength(2)
    expect(collection.features[0].properties.dayLabel).toBe('Day 1 · Tokyo')
  })
})

describe('useMarkerLayer', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
  })

  it('registers clustered layers and highlights the active day', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const selection = vi.fn()

    scope.run(() => {
      useMarkerLayer({
        map,
        items,
        days,
        activeDayId: 'day-1',
        onSelect: selection,
      })
    })

    await nextTick()

    expect(map.getSource('itinerary-markers')).toBeDefined()
    expect(map.getLayer('itinerary-markers-pin')).toBeDefined()
    expect(map.getLayer('itinerary-markers-clusters')).toBeDefined()
    expect(map.getLayer('itinerary-markers-cluster-count')).toBeDefined()
    expect((map as unknown as FakeMap).setFeatureState).toHaveBeenCalled()

    const highlighted = (
      map as unknown as FakeMap
    ).setFeatureState.mock.calls.filter(
      ([target, state]) => target.id === 'item-1' && state.active === true,
    )
    const dimmed = (
      map as unknown as FakeMap
    ).setFeatureState.mock.calls.filter(
      ([target, state]) => target.id === 'item-2' && state.active === false,
    )

    expect(highlighted.length).toBeGreaterThan(0)
    expect(dimmed.length).toBeGreaterThan(0)
  })

  it.each([6, 14])(
    'keeps %i close stops separate and reachable in order',
    (count) => {
      const map = new FakeMap()
      const selection = vi.fn()
      const crowded = closeStops(count)
      expect(crowded).toHaveLength(count)
      scope.run(() =>
        useMarkerLayer({
          map: map as unknown as MapLibreMap,
          items: [...crowded].reverse(),
          days,
          activeDayId: 'day-4',
          nextItemId: 'aquarium',
          onSelect: selection,
        }),
      )
      const data = map.getSource('itinerary-markers')?.data as ReturnType<
        typeof buildMarkerCollection
      >
      expect(data.features.map((f) => f.properties.itemId)).toEqual(
        crowded.map((item) => item.id),
      )
      const boxes: { x: number; y: number; half: number }[] = []
      for (const [i, feature] of data.features.entries()) {
        const p = feature.properties
        expect(p.order).toBe(i + 1)
        expect(feature.geometry.coordinates).toEqual([
          crowded[i].location.lng,
          crowded[i].location.lat,
        ])
        const at = map.project(feature.geometry.coordinates as [number, number])
        const x = at.x + p.iconOffset[0],
          y = at.y + p.iconOffset[1],
          half = p.next ? 34 : 24
        expect(x - half).toBeGreaterThanOrEqual(0)
        expect(x + half).toBeLessThanOrEqual(350)
        expect(y).toBeGreaterThanOrEqual(24)
        expect(y).toBeLessThanOrEqual(226)
        expect(
          boxes.some(
            (b) =>
              Math.abs(x - b.x) < b.half + half - 0.01 &&
              Math.abs(y - b.y) < 47.99,
          ),
        ).toBe(false)
        boxes.push({ x, y, half })
        map.trigger('click', 'itinerary-markers-pin', { features: [feature] })
        expect(selection).toHaveBeenLastCalledWith({
          item: crowded[i],
          day: null,
        })
      }
    },
  )

  it('opens every number from a stack in a narrow strip and retains the ring', () => {
    const map = new FakeMap()
    const crowded = closeStops(14)
    const selection = vi.fn()
    vi.spyOn(map, 'getCanvas').mockReturnValue({
      clientWidth: 112,
      clientHeight: 344,
    })
    vi.spyOn(map, 'project').mockReturnValue({ x: 56, y: 172 })
    scope.run(() =>
      useMarkerLayer({
        map: map as unknown as MapLibreMap,
        items: crowded,
        days,
        activeDayId: 'day-4',
        nextItemId: 'aquarium',
        onSelect: selection,
      }),
    )
    const read = () =>
      (
        map.getSource('itinerary-markers')?.data as ReturnType<
          typeof buildMarkerCollection
        >
      ).features.filter((f) => !f.properties.hidden)
    const opened = new Set<string>()
    for (const count of [2, 11]) {
      const shown = read()
      expect(shown.filter((f) => f.properties.next).map((f) => f.id)).toEqual([
        'aquarium',
      ])
      const stack = shown.find((f) => f.properties.overflowCount)
      expect(stack?.properties.overflowCount).toBe(count)
      const boxes: { x: number; y: number; half: number }[] = []
      for (const feature of shown) {
        const p = feature.properties
        const x = p.iconOffset[0],
          y = p.iconOffset[1] + (p.overflowCount ? 6 : 0),
          half = p.next ? 34 : 24
        expect(
          boxes.some(
            (b) => Math.abs(x - b.x) < half + b.half && Math.abs(y - b.y) < 48,
          ),
        ).toBe(false)
        boxes.push({ x, y, half })
        if (feature === stack) continue
        map.trigger('click', 'itinerary-markers-pin', { features: [feature] })
        expect(selection.mock.lastCall?.[0].item.id).toBe(p.itemId)
        opened.add(p.itemId)
      }
      map.trigger('click', 'itinerary-markers-clusters', {
        target: map,
        features: [stack],
      })
    }
    expect(opened).toEqual(new Set(crowded.map((s) => s.id)))
    expect(
      read().find((f) => f.properties.overflowCount)?.properties.overflowCount,
    ).toBe(2)
  })

  it('emits selection callbacks for unclustered pin clicks', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const selection = vi.fn()

    scope.run(() => {
      useMarkerLayer({
        map,
        items,
        days,
        activeDayId: null,
        onSelect: selection,
      })
    })

    await nextTick()
    ;(map as unknown as FakeMap).trigger('click', 'itinerary-markers-pin', {
      features: [{ id: 'item-2' }],
    })

    expect(selection).toHaveBeenCalledWith({
      item: items[1],
      day: days[1],
    })
  })
})
