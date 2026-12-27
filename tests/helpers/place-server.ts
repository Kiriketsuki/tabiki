import type { Page } from '@playwright/test'

export const PLACE_SERVER = 'https://overpass-api.de/**'

export interface MadeUpPlace {
  readonly lat: number
  readonly lon: number
  readonly tags: Readonly<Record<string, string>>
}

/**
 * Answers like the real place server: it reads the area of the question in the
 * order south, west, north, east, and gives only the places in that area.
 */
export function answerPlaces(
  body: string | null,
  places: readonly MadeUpPlace[],
): { status: number; json: unknown } {
  const question = new URLSearchParams(body ?? '').get('data') ?? ''
  const sides = /\[bbox:([^\]]*)\]/.exec(question)?.[1].split(',').map(Number)
  const [south, west, north, east] = sides ?? []
  const isArea =
    sides?.length === 4 &&
    [south, north].every((side) => Math.abs(side) <= 90) &&
    [west, east].every((side) => Math.abs(side) <= 180) &&
    south < north
  if (!isArea) return { status: 400, json: { remark: 'wrong area' } }

  const elements = places
    .map((place, index) => ({ type: 'node', id: index + 1, ...place }))
    .filter(
      ({ lat, lon }) =>
        lat >= south && lat <= north && lon >= west && lon <= east,
    )
  return { status: 200, json: { elements } }
}

export async function stubPlaceServer(
  page: Page,
  places: readonly MadeUpPlace[],
): Promise<void> {
  await page.route(PLACE_SERVER, (route) =>
    route.fulfill(answerPlaces(route.request().postData(), places)),
  )
}
