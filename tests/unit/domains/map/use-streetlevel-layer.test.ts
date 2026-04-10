import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  buildMapillaryWebUrl,
  buildStreetlevelCollection,
  useStreetlevelLayer,
} from '@/domains/map/composables/use-streetlevel-layer'

class FakeGeoJSONSource {
  data: unknown

  constructor(data: unknown) {
    this.data = data
  }

  setData = vi.fn((data: unknown) => {
    this.data = data
  })
}

class FakeMap {
  readonly sources = new Map<string, FakeGeoJSONSource>()
  readonly layers = new Set<string>()
  readonly handlers = new Map<string, (event: unknown) => void>()

  readonly addSource = vi.fn((id: string, spec: { data: unknown }) => {
    this.sources.set(id, new FakeGeoJSONSource(spec.data))
  })

  readonly getSource = vi.fn((id: string) => this.sources.get(id))
  readonly getLayer = vi.fn((id: string) =>
    this.layers.has(id) ? { id } : undefined,
  )
  readonly addLayer = vi.fn((layer: { id: string }) => {
    this.layers.add(layer.id)
  })
  readonly removeLayer = vi.fn((id: string) => {
    this.layers.delete(id)
  })
  readonly removeSource = vi.fn((id: string) => {
    this.sources.delete(id)
  })
  readonly setLayoutProperty = vi.fn()

  on(event: string, layerId: string, handler: (event: unknown) => void): void {
    this.handlers.set(`${event}:${layerId}`, handler)
  }

  off(event: string, layerId: string, handler: (event: unknown) => void): void {
    const key = `${event}:${layerId}`
    if (this.handlers.get(key) === handler) {
      this.handlers.delete(key)
    }
  }

  triggerClick(layerId: string, featureId: string): void {
    this.handlers
      .get(`click:${layerId}`)
      ?.({ features: [{ id: featureId }] })
  }
}

const coveragePayload = {
  data: [
    {
      id: 'image-1',
      image_key: 'image-1',
      computed_geometry: {
        coordinates: [139.6917, 35.6895] as const,
      },
      captured_at: '2026-04-09T00:00:00.000Z',
      thumb_256_url: 'https://example.test/thumb-1.jpg',
      sequence_id: 'seq-1',
    },
    {
      id: 'image-1',
      image_key: 'image-1',
      computed_geometry: {
        coordinates: [139.6917, 35.6895] as const,
      },
    },
  ],
} as const

describe('buildStreetlevelCollection', () => {
  it('normalizes Mapillary coverage nodes into unique coverage points', () => {
    const points = buildStreetlevelCollection(coveragePayload)

    expect(points).toHaveLength(1)
    expect(points[0]).toMatchObject({
      id: 'image-1',
      image_key: 'image-1',
      lat: 35.6895,
      lng: 139.6917,
      captured_at: '2026-04-09T00:00:00.000Z',
      thumbnail_url: 'https://example.test/thumb-1.jpg',
      viewer_url: buildMapillaryWebUrl('image-1'),
      sequence_id: 'seq-1',
    })
  })
})

describe('useStreetlevelLayer', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
    vi.clearAllMocks()
  })

  it('fetches coverage by bbox, syncs the map, and exposes point selection', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const response = {
      ok: true,
      json: () => Promise.resolve(coveragePayload),
    } as Response
    const fetchMock = vi.fn(() => Promise.resolve(response))
    const onSelect = vi.fn()
    const enabled = ref(true)
    const bbox = ref<[number, number, number, number]>([
      139.5, 35.5, 139.8, 35.8,
    ])

    let api: ReturnType<typeof useStreetlevelLayer> | null = null
    scope.run(() => {
      api = useStreetlevelLayer({
        map: ref(map as never),
        bbox,
        enabled,
        token: ref('mapillary-token'),
        fetchImpl: fetchMock as unknown as typeof fetch,
        onSelect,
      })
    })

    await nextTick()
    await nextTick()

    const [requestUrl, requestInit] = (
      fetchMock as unknown as {
        mock: { calls: Array<[string, RequestInit]> }
      }
    ).mock.calls[0] ?? []

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(requestUrl).not.toContain('access_token')
    expect(requestUrl).toContain('bbox=139.5%2C35.5%2C139.8%2C35.8')
    expect(requestUrl).toContain('limit=100')
    expect((requestInit?.headers as Record<string, string>)?.Authorization).toBe(
      'OAuth mapillary-token',
    )
    expect(api).not.toBeNull()
    expect(api!.status.value).toBe('ready')
    expect(api!.points.value).toHaveLength(1)
    expect(api!.collection.value.features).toHaveLength(1)
    expect((map as unknown as FakeMap).addSource).toHaveBeenCalledOnce()
    expect((map as unknown as FakeMap).addLayer).toHaveBeenCalledOnce()
    expect((map as unknown as FakeMap).setLayoutProperty).toHaveBeenCalledWith(
      'trkip-streetlevel-layer',
      'visibility',
      'visible',
    )

    ;(map as unknown as FakeMap).triggerClick(
      'trkip-streetlevel-layer',
      'image-1',
    )

    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'mapillary',
        point: expect.objectContaining({
          id: 'image-1',
          viewer_url: buildMapillaryWebUrl('image-1'),
        }),
      }),
    )
    expect(api!.selectedPoint.value).toMatchObject({
      source: 'mapillary',
      point: expect.objectContaining({ id: 'image-1' }),
    })
  })

  it('stays idle without a token or offline access', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const fetchMock = vi.fn()
    const scopeOffline = effectScope()

    scopeOffline.run(() => {
      useStreetlevelLayer({
        map: ref(map as never),
        bbox: ref<[number, number, number, number]>([
          139.5, 35.5, 139.8, 35.8,
        ]),
        enabled: ref(true),
        fetchImpl: fetchMock as unknown as typeof fetch,
        isOnline: () => false,
      })
    })

    await nextTick()

    expect(fetchMock).not.toHaveBeenCalled()
    expect((map as unknown as FakeMap).addSource).not.toHaveBeenCalled()
    expect((map as unknown as FakeMap).addLayer).not.toHaveBeenCalled()

    scopeOffline.stop()
  })

  it('stays inert while disabled by default', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const fetchImpl = vi.fn()

    scope.run(() => {
      useStreetlevelLayer({
        map: ref(map as never),
        bbox: ref<[number, number, number, number]>([
          139.5, 35.5, 139.8, 35.8,
        ]),
        token: ref('mapillary-token'),
        fetchImpl,
      })
    })

    await nextTick()

    expect(fetchImpl).not.toHaveBeenCalled()
    expect((map as unknown as FakeMap).addSource).not.toHaveBeenCalled()
    expect((map as unknown as FakeMap).addLayer).not.toHaveBeenCalled()
    expect((map as unknown as FakeMap).setLayoutProperty).not.toHaveBeenCalled()
  })

  it('hides an existing street-level layer when the toggle is turned off', async () => {
    const map = new FakeMap() as unknown as MapLibreMap
    const response = {
      ok: true,
      json: () => Promise.resolve(coveragePayload),
    } as Response
    const fetchMock = vi.fn(() => Promise.resolve(response))
    const enabled = ref(true)

    scope.run(() => {
      useStreetlevelLayer({
        map: ref(map as never),
        bbox: ref<[number, number, number, number]>([
          139.5, 35.5, 139.8, 35.8,
        ]),
        enabled,
        token: ref('mapillary-token'),
        fetchImpl: fetchMock as unknown as typeof fetch,
      })
    })

    await nextTick()
    await nextTick()

    enabled.value = false

    await nextTick()

    expect(fetchMock).toHaveBeenCalledOnce()
    expect((map as unknown as FakeMap).setLayoutProperty).toHaveBeenLastCalledWith(
      'trkip-streetlevel-layer',
      'visibility',
      'none',
    )
  })
})
