import type { Trip } from '@/lib/trkip-format'

export interface DuplicateId {
  readonly field: string
  readonly name: string
  readonly id: string
}

const asList = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : []

const valuesOf = (list: unknown, key: string): string[] =>
  asList(list)
    .map((entry) => (entry as Record<string, unknown> | null)?.[key])
    .filter((value): value is string => typeof value === 'string')

const repeated = (ids: readonly string[]): string[] => [
  ...new Set(ids.filter((id, index) => ids.indexOf(id) !== index)),
]

/**
 * Finds each ID that the trip file uses twice for the same kind of entry. The
 * second entry would replace the first one without a word.
 */
export function findDuplicateIds(trip: Trip): DuplicateId[] {
  const bookings = asList(trip.bookings)
  const kinds = [
    { field: 'bookings', name: 'booking', ids: valuesOf(bookings, 'id') },
    {
      field: 'bookings',
      name: 'file',
      ids: bookings.flatMap((booking) =>
        valuesOf((booking as Record<string, unknown>)['attachments'], 'id'),
      ),
    },
    {
      field: 'budget',
      name: 'budget category',
      ids: valuesOf(
        (trip.budget as { categories?: unknown } | null | undefined)
          ?.categories,
        'category',
      ),
    },
    {
      field: 'map',
      name: 'place',
      ids: valuesOf(
        (trip.map as { pins?: unknown } | null | undefined)?.pins,
        'id',
      ),
    },
  ]
  return kinds.flatMap(({ field, name, ids }) =>
    repeated(ids).map((id) => ({ field, name, id })),
  )
}

export const describeDuplicate = ({ name, id }: DuplicateId): string =>
  `The trip file holds the ${name} "${id}" twice.`
