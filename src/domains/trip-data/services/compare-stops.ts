import type { Item } from '@/lib/trkip-format'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { DayConflict } from '@/domains/trip-data/types/import-types'
import { cityNames } from '@/domains/trip/city-names'
import { pointOf } from '@/shared/point'

/** One line of the comparison. A line with both sides is one stop. */
export type StopRow =
  | {
      readonly isSame: true
      readonly yours: PersistedItem
      readonly incoming: Item
    }
  | {
      readonly isSame: false
      readonly yours?: PersistedItem
      readonly incoming?: Item
    }

type Stop = Item | PersistedItem

/** The ID and the position belong to the database. A person never sees them. */
const HIDDEN = new Set(['id', 'day_id', 'sort_order'])
/** Without a value, the page shows the same as with "false". */
const OFF_BY_DEFAULT = new Set(['booked', 'skipped'])

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || value === ''

/** The same content gives the same text, in any order of the fields. */
function textOf(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(textOf).join()}]`
  if (typeof value !== 'object' || value === null) return JSON.stringify(value)
  const entries = Object.entries(value)
    .filter(([, part]) => !isEmpty(part))
    .sort(([a], [b]) => (a < b ? -1 : 1))
  return `{${entries.map(([key, part]) => `${key}:${textOf(part)}`).join()}}`
}

function visible(key: string, value: unknown, stop: Stop): unknown {
  if (key === 'location') {
    const { name, address } = stop.location ?? {}
    return { name, address, ...pointOf(stop.location) }
  }
  if (key === 'cost') {
    const { amount, currency } = stop.cost ?? {}
    return isEmpty(amount) ? undefined : { amount, currency }
  }
  return value === false && OFF_BY_DEFAULT.has(key) ? undefined : value
}

/**
 * All that a person can see of a stop. A field that this app does not know counts
 * too, so that no difference goes away without a word.
 */
function contentOf(stop: Stop): ReadonlyMap<string, string> {
  return new Map(
    Object.entries(stop)
      .filter(([key]) => !HIDDEN.has(key))
      .map(([key, value]): [string, unknown] => [
        key,
        visible(key, value, stop),
      ])
      .filter(([, value]) => !isEmpty(value))
      .map(([key, value]): [string, string] => [key, textOf(value)])
      .filter(([, text]) => text !== '{}'),
  )
}

/** The names of the fields that a person sees in another form on each side. */
export function changedFields(a: Stop, b: Stop): readonly string[] {
  const [left, right] = [contentOf(a), contentOf(b)]
  return [...new Set([...left.keys(), ...right.keys()])].filter(
    (key) => left.get(key) !== right.get(key),
  )
}

/** Two stops with the same key look the same to a person. */
export const contentKey = (stop: Stop): string =>
  textOf(Object.fromEntries(contentOf(stop)))

interface Pairs {
  /** The own stop for each stop of the file that has one. */
  readonly partners: ReadonlyMap<Item, PersistedItem>
  readonly same: ReadonlySet<Item>
}

/** Pairs equal stops first, also with another ID. The same ID comes after them. */
function pairStops(
  yours: readonly PersistedItem[],
  incoming: readonly Item[],
  byName: boolean,
): Pairs {
  const partners = new Map<Item, PersistedItem>()
  const pairBy = (key: (stop: Stop) => string): void => {
    const paired = new Set(partners.values())
    const free = yours.filter((stop) => !paired.has(stop))
    for (const stop of incoming.filter((item) => !partners.has(item))) {
      const wanted = key(stop)
      const index = free.findIndex((own) => key(own) === wanted)
      if (index >= 0) partners.set(stop, free.splice(index, 1)[0])
    }
  }
  const keys = new Map(
    [...yours, ...incoming].map((stop) => [stop, contentKey(stop)]),
  )
  pairBy((stop) => `${stop.id}\n${keys.get(stop)}`)
  pairBy((stop) => keys.get(stop)!)
  const same = new Set(partners.keys())
  pairBy((stop) => stop.id)
  if (byName) pairBy((stop) => stop.name)
  return { partners, same }
}

/** The IDs of the stops that moved to another day, for each side. */
export interface MovedIds {
  readonly yours: ReadonlySet<string>
  readonly incoming: ReadonlySet<string>
}

const NONE: MovedIds = { yours: new Set(), incoming: new Set() }

const without = <T extends Stop>(
  stops: readonly T[],
  moved: ReadonlySet<string>,
): T[] => stops.filter(({ id }) => !moved.has(id))

/** The stops of one day that have no partner on the other side. */
export function openStops(
  yours: readonly PersistedItem[],
  incoming: readonly Item[],
  moved: MovedIds,
  byName: boolean,
): { readonly yours: PersistedItem[]; readonly incoming: Item[] } {
  const own = without(yours, moved.yours)
  const file = without(incoming, moved.incoming)
  const { partners } = pairStops(own, file, byName)
  const paired = new Set(partners.values())
  return {
    yours: own.filter((stop) => !paired.has(stop)),
    incoming: file.filter((stop) => !partners.has(stop)),
  }
}

/**
 * Puts the two sides of one day together. The same ID or else the same name makes
 * one changed stop. Each stop is in one line only, so a stop that a side has
 * twice stays. A stop that moved to another day is in no line.
 */
export function compareStops(
  yours: readonly PersistedItem[],
  incoming: readonly Item[],
  moved: MovedIds = NONE,
): readonly StopRow[] {
  const own = without(yours, moved.yours)
  const file = without(incoming, moved.incoming)
  const { partners, same } = pairStops(own, file, true)
  return inOrder(own, file, partners, same)
}

/** Your order leads. A stop that only the file has follows the one before it. */
function inOrder(
  yours: readonly PersistedItem[],
  incoming: readonly Item[],
  partners: ReadonlyMap<Item, PersistedItem>,
  same: ReadonlySet<Item>,
): readonly StopRow[] {
  const files = new Map([...partners].map(([file, own]) => [own, file]))
  const rows = yours.map((own): StopRow => {
    const file = files.get(own)
    return file && same.has(file)
      ? { isSame: true, yours: own, incoming: file }
      : { isSame: false, yours: own, incoming: file }
  })
  incoming.forEach((file, index) => {
    if (partners.has(file)) return
    const before = rows.findIndex((row) => row.incoming === incoming[index - 1])
    const place = index === 0 ? 0 : before + 1
    rows.splice(place, 0, { isSame: false, incoming: file })
  })
  return rows
}

/** The ID of the own stop for each equal stop of the file. */
export const equalIds = (
  yours: readonly PersistedItem[],
  incoming: readonly Item[],
): ReadonlyMap<string, string> =>
  new Map(
    compareStops(yours, incoming).flatMap((row): [string, string][] =>
      row.isSame ? [[row.incoming.id, row.yours.id]] : [],
    ),
  )

export type DayField = 'title' | 'cities' | 'body'

const citiesOf = (day: { cities?: readonly string[] }): string =>
  JSON.stringify(cityNames(day.cities).sort())

/** The number of a day follows from its date, so it is no difference. */
export function changedDayFields({
  existingDay,
  incomingDay,
}: Pick<DayConflict, 'existingDay' | 'incomingDay'>): readonly DayField[] {
  const changed: Readonly<Record<DayField, boolean>> = {
    title: (incomingDay.title ?? null) !== (existingDay.title ?? null),
    cities: citiesOf(incomingDay) !== citiesOf(existingDay),
    body: incomingDay.body !== existingDay.body,
  }
  return (Object.keys(changed) as DayField[]).filter((field) => changed[field])
}
