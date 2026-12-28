import { BUDGET_CATEGORY_WORDS } from '@/domains/budget/budget-words'
import { priceWords } from '@/shared/price-words'
import { fieldsForJson } from '@/shared/db/extraFields'
import type { TripBackup } from '../repositories/BackupRepository'
import { canonicalize } from './export-service'
import { daysWithItems } from './merge-service'

interface Entry {
  name: string
  value: string
}

interface Group {
  label: string
  rows: Map<string, Entry>
}

function group<T>(
  label: string,
  records: readonly T[],
  identify: (row: T) => [string, string],
): Group {
  const rows = new Map<string, Entry>()
  for (const row of records) {
    const [id, name] = identify(row)
    const value = JSON.stringify(canonicalize(fieldsForJson(row)))
    rows.set(id, { name, value })
  }
  return { label, rows }
}

/**
 * A backup of an older version holds a second copy of the tags and the budget in
 * the trip. The comparison has groups of their own for both. The date of the trip
 * changes with each edit, and the group of that edit already shows it.
 */
const withoutCopies = (trip: TripBackup['trip']): TripBackup['trip'] => ({
  ...trip,
  tags: undefined,
  budget: undefined,
  updated_at: '',
})

function groups(data: TripBackup) {
  const bookings = new Map(data.bookings.map((row) => [row.id, row.name]))
  const stops = new Map<string, string>()
  for (const { day, items } of daysWithItems(data)) {
    for (const item of items)
      stops.set(item.id, `${item.name} (day ${day.day_number})`)
  }
  // A new field in the backup must have a label and a way to match its records.
  return {
    trip: group('trip details', [withoutCopies(data.trip)], (row) => [
      row.id,
      row.name,
    ]),
    days: group('day', data.days, (row) => [row.id, row.title || row.date]),
    items: group('stop', data.items, (row) => [
      row.id,
      stops.get(row.id) ?? row.name,
    ]),
    bookings: group('booking', data.bookings, (row) => [row.id, row.name]),
    booking_attachments: group(
      'file',
      // A restore may choose new paths. changedFiles checks the bytes at each path.
      data.booking_attachments.map((file) => ({
        ...file,
        file_path: undefined,
        thumbnail_path: undefined,
      })),
      (row) => [row.id, row.filename],
    ),
    pins: group('saved place', data.pins, (row) => [
      row.id,
      row.location.name ||
        row.location.address ||
        row.poi_data?.name ||
        `${row.location.lat}, ${row.location.lng}`,
    ]),
    budget_plan: group(
      'budget',
      data.budget_plan ? [data.budget_plan] : [],
      (row) => [row.trip_id, priceWords(row.total_amount, row.home_currency)],
    ),
    budget_categories: group(
      'budget category',
      data.budget_categories ?? [],
      (row) => [row.category, BUDGET_CATEGORY_WORDS[row.category]],
    ),
    overrides: group('own budget choice', data.overrides, (row) => [
      row.booking_id,
      bookings.get(row.booking_id) ?? row.booking_id,
    ]),
    destinations: group('destination', data.destinations, (row) => [
      row.id,
      row.name,
    ]),
    tags: group('tag', data.tags, (tag) => [tag, tag]),
    routes: group('route', data.routes, (row) => [
      row.id,
      `${stops.get(row.from_item_id) ?? row.from_item_id} to ${stops.get(row.to_item_id) ?? row.to_item_id}`,
    ]),
    booking_links: group('stop with a booking', data.booking_links, (row) => [
      JSON.stringify([row.booking_id, row.item_id]),
      `${bookings.get(row.booking_id) ?? row.booking_id} to ${stops.get(row.item_id) ?? row.item_id}`,
    ]),
    map: group('map', data.map ? [data.map] : [], () => ['map', 'map']),
  } satisfies Record<keyof TripBackup, Group>
}

const PLURALS: Readonly<Record<string, string>> = {
  'budget category': 'budget categories',
  'stop with a booking': 'stops with a booking',
}

function describe(label: string, names: string[]) {
  if (label === 'budget' || label === 'map' || label === 'trip details')
    return label[0].toUpperCase() + label.slice(1)
  return `${names.length} ${names.length === 1 ? label : (PLURALS[label] ?? label + 's')}`
}

export interface ComparisonLine {
  label: string
  names: string[]
}

export interface ComparisonSection {
  heading: string
  lines: ComparisonLine[]
}

export interface RestoreQuestion {
  device: string
  backup: string
  position: number
  total: number
  /** Another window changed the trip after the person answered. */
  isRepeat: boolean
  sections: ComparisonSection[]
}

function compare(
  local: Group,
  incoming: Group,
  fileChanges?: ReadonlySet<string>,
) {
  const removed: string[] = []
  const different: string[] = []
  const added: string[] = []
  for (const [id, row] of local.rows) {
    const other = incoming.rows.get(id)
    if (!other) removed.push(row.name)
    else if (row.value !== other.value || fileChanges?.has(id))
      different.push(
        local.label === 'budget'
          ? `Device: ${row.name} · Backup: ${other.name}`
          : row.name,
      )
  }
  for (const [id, row] of incoming.rows) {
    if (!local.rows.has(id)) added.push(row.name)
  }
  return { removed, different, added }
}

/** Compares all parts of two trips. The app computes the routes by itself. */
export function hasSameContent(a: TripBackup, b: TripBackup): boolean {
  const before = groups(a)
  const after = groups(b)
  return (Object.keys(before) as (keyof TripBackup)[])
    .filter((key) => key !== 'routes')
    .every((key) => {
      const { removed, different, added } = compare(before[key], after[key])
      return removed.length + different.length + added.length === 0
    })
}

export function replacementQuestion(
  local: TripBackup,
  incoming: TripBackup,
  fileChanges: ReadonlySet<string>,
) {
  const before = groups(local)
  const after = groups(incoming)
  const changes: Record<'removed' | 'different' | 'added', ComparisonSection> =
    {
      removed: { heading: 'You will lose', lines: [] },
      different: { heading: 'Different on this device', lines: [] },
      added: { heading: 'The backup adds', lines: [] },
    }
  for (const key of Object.keys(before) as (keyof TripBackup)[]) {
    const diff = compare(
      before[key],
      after[key],
      key === 'booking_attachments' ? fileChanges : undefined,
    )
    for (const kind of ['removed', 'different', 'added'] as const) {
      const names = diff[kind]
      if (names.length)
        changes[kind].lines.push({
          label: describe(before[key].label, names),
          names,
        })
    }
  }
  const sections = Object.values(changes).filter(
    (section) => section.lines.length,
  )
  if (!sections.length) return null
  return { device: local.trip.name, backup: incoming.trip.name, sections }
}
