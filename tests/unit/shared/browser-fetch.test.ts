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
    await client.search({ bbox: [0, 0, 1, 1], query: 'museum' })

    expect(strictFetch).toHaveBeenCalledOnce()
    expect(client.lastError).toBeNull()
  })
})
