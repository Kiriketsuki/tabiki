import { afterEach, describe, expect, it, vi } from 'vitest'
import { OverpassClient } from '@/domains/map/services/OverpassClient'

describe('browserFetch', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lets a client call a fetch that refuses another owner', async () => {
    const strictFetch = vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis)
        throw new TypeError('Illegal invocation')
      return Promise.resolve(new Response('{"elements":[]}'))
    })
    vi.stubGlobal('fetch', strictFetch)

    const client = new OverpassClient()
    const area = { south: 0, west: 0, north: 1, east: 1 }
    const places = await client.search({ bbox: area, query: 'museum' })

    expect(strictFetch).toHaveBeenCalledOnce()
    expect(places).toEqual([])
  })
})
