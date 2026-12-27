import { describe, expect, it, vi } from 'vitest'
import {
  OverpassClient,
  type OverpassBbox,
} from '@/domains/map/services/OverpassClient'
import { answerPlaces, type MadeUpPlace } from '@test/helpers/place-server'

const TOKYO = { south: 35, west: 139, north: 36, east: 140 }
const LISBON = { south: 38.6, west: -9.3, north: 38.8, east: -9 }

describe('OverpassClient', () => {
  it('builds bbox text/category queries and returns candidate pins', async () => {
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? init.body : ''
      const query = new URLSearchParams(body).get('data') ?? ''
      expect(query).toContain(
        'nwr["amenity"~"restaurant|cafe|bar|fast_food|food_court|biergarten",i]',
      )
      expect(query).toContain('["name"~"r(a|á|à|â|ã|ä|å|ā|ă)m')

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
      bbox: TOKYO,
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
      bbox: TOKYO,
      categories: ['food', 'unknown_category', 'malicious"inject'],
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(results).toEqual([])
  })

  const PLACES: readonly MadeUpPlace[] = [
    { lat: 35.71, lon: 139.77, tags: { name: '上野', 'name:en': 'Ueno' } },
    { lat: 38.71, lon: -9.14, tags: { name: "St. Mary's Café" } },
  ]
  const askServer = (questions: string[] = []) =>
    new OverpassClient({
      fetchImpl: ((_input, init) => {
        const body = init?.body as string
        questions.push(new URLSearchParams(body).get('data') ?? '')
        const { status, json } = answerPlaces(body, PLACES)
        return Promise.resolve(Response.json(json, { status }))
      }) as typeof fetch,
    })
  const names = async (bbox: OverpassBbox) =>
    (await askServer().search({ bbox, query: 'any' })).map(
      (place) => place.location.name,
    )

  it('asks for the area that the map shows', async () => {
    expect(await names(TOKYO)).toEqual(['Ueno (上野)'])
    expect(await names(LISBON)).toEqual(["St. Mary's Café"])
    // The map can show Tokyo one turn around the world later.
    const later = { ...TOKYO, west: TOKYO.west + 360, east: TOKYO.east + 360 }
    expect(await names(later)).toEqual(['Ueno (上野)'])
    expect(await names({ ...TOKYO, west: -300, east: 200 })).toHaveLength(1)
  })

  /** The pattern as the server reads it, between the quotes of the question. */
  const patternFor = async (query: string) => {
    const questions: string[] = []
    await askServer(questions).search({ bbox: LISBON, query })
    const text = /\["name"~"((?:[^"\\]|\\.)*)",i\]/.exec(questions[0])?.[1]
    return new RegExp((text ?? 'nothing').replace(/\\(.)/g, '$1'), 'i')
  }

  it.each([
    ['cafe', 'Café Central', true],
    ['Café', 'CAFE CENTRAL', true],
    ['são', 'Sao Bento', true],
    ["mary's", 'St. Mary’s', true],
    ['mary’s', "St. Mary's", true],
    ['st. m', "St. Mary's", true],
    ['st. m', 'Stay Medium', false],
    ['bar (old', 'Bar (old)', true],
    ['say "hi"', 'Say "Hi"', true],
    ['back\\slash', 'Back\\Slash', true],
    ['が', 'か', false],
    ['上野', '上野駅', true],
    ['time out', 'Time and Out', true],
  ])('finds %s in %s: %s', async (query, name, found) => {
    expect((await patternFor(query)).test(name)).toBe(found)
  })

  it.each<[string, () => Promise<Response>]>([
    ['400', () => Promise.resolve(new Response('', { status: 400 }))],
    ['429', () => Promise.resolve(new Response('', { status: 429 }))],
    ['504', () => Promise.resolve(new Response('', { status: 504 }))],
    [
      'a late answer of the server',
      () =>
        Promise.resolve(
          Response.json({
            elements: [],
            remark: 'runtime error: Query timed out in "query" at line 1',
          }),
        ),
    ],
    ['no signal', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('fails after %s, and never says "no places"', async (_name, answer) => {
    const client = new OverpassClient({ fetchImpl: answer })

    await expect(
      client.search({ bbox: LISBON, categories: ['food'] }),
    ).rejects.toThrow()
  })
})
