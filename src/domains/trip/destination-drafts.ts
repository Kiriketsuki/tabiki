import { isPoint, type Point } from '@/shared/point'
import type { PersistedDestination } from './models/persisted'

/** A destination as the form shows it. The place stays text while a person types. */
export interface DestinationDraft {
  /** A new destination has no ID yet. The key keeps its row on the screen. */
  readonly key: string
  readonly id?: string
  readonly name: string
  readonly country: string
  readonly place: string
}

export interface DestinationValues {
  readonly name: string
  readonly country?: string
  readonly lat?: number
  readonly lng?: number
}

/** Only what the person changed, so a change from another window stays. */
export interface DestinationChanges {
  readonly add: readonly DestinationValues[]
  readonly change: readonly (DestinationValues & { readonly id: string })[]
  readonly removeIds: readonly string[]
  /** The cities of a day name a destination, so they follow its new name. */
  readonly renames: readonly { readonly from: string; readonly to: string }[]
}

const NUMBER = String.raw`(-?\d+(?:[.,]\d+)?)\s*°?\s*`
const PLACE = new RegExp(
  String.raw`^\(?\s*${NUMBER}([NS])?\s*[,;\s]\s*${NUMBER}([EW])?\s*\)?$`,
  'i',
)

const toNumber = (text: string, side = ''): number =>
  Number(text.replace(',', '.')) * (/[SW]/i.test(side) ? -1 : 1)

/**
 * Reads "38.71, -9.14", as a map app copies it. An empty text has no place, and a
 * text that is no place on the globe reads as null.
 */
export function readPlace(text: string): Point | null | undefined {
  // A copied text can hold the minus sign U+2212.
  const clean = text.trim().replaceAll('\u2212', '-')
  if (!clean) return undefined
  // "38,71" is one number with a decimal comma and not two numbers.
  if (!/[\s;.]/.test(clean)) return null
  const [, lat, south, lng, west] = PLACE.exec(clean) ?? []
  if (!lat || !lng) return null
  const point = { lat: toNumber(lat, south), lng: toNumber(lng, west) }
  return isPoint(point) ? point : null
}

/** Four places after the point are about ten metres. */
const PLACES = 4
export const placeText = ({ lat, lng }: Point): string =>
  [lat, lng].map((value) => Number(value.toFixed(PLACES))).join(', ')

export function toDraft(destination: PersistedDestination): DestinationDraft {
  const { id, name, country = '' } = destination
  const place = isPoint(destination)
    ? `${destination.lat}, ${destination.lng}`
    : ''
  return { key: id, id, name, country, place }
}

function toValues(draft: DestinationDraft): DestinationValues {
  const country = draft.country.trim()
  return {
    name: draft.name.trim(),
    ...(country && { country }),
    ...readPlace(draft.place),
  }
}

/** Compares the form with what it showed at first. */
export function changesOf(
  before: readonly DestinationDraft[],
  after: readonly DestinationDraft[],
): DestinationChanges {
  const old = new Map(before.map((draft) => [draft.id, draft]))
  const isChanged = (draft: DestinationDraft) => {
    const was = old.get(draft.id)
    return (['name', 'country', 'place'] as const).some(
      (field) => was?.[field] !== draft[field],
    )
  }
  const kept = new Set(after.map(({ id }) => id))
  return {
    add: after.filter(({ id }) => !id).map(toValues),
    change: after.flatMap((draft) =>
      draft.id && isChanged(draft)
        ? [{ id: draft.id, ...toValues(draft) }]
        : [],
    ),
    renames: after.flatMap(({ id, name }) => {
      const from = id && old.get(id)?.name
      const to = name.trim()
      return from && from !== to ? [{ from, to }] : []
    }),
    removeIds: before.flatMap(({ id }) => (id && !kept.has(id) ? [id] : [])),
  }
}
