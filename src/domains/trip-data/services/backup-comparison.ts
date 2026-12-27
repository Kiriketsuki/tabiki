import type { TripBackup } from '../repositories/BackupRepository'
import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'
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
    rows.set(id, { name, value: JSON.stringify(canonicalize(row)) })
  }
  return { label, rows }
}

function groups(data: TripBackup) {
  const bookings = new Map(data.bookings.map((row) => [row.id, row.name]))
  const stops = new Map<string, string>()
  for (const { day, items } of daysWithItems(data)) {
    for (const item of items)
      stops.set(item.id, `${item.name} (day ${day.day_number})`)
  }
  // A new field in the backup must have a label and a way to match its records.
  return {
    trip: group('trip details', [data.trip], (row) => [row.id, row.name]),
    days: group('day', data.days, (row) => [row.id, row.title || row.date]),
    items: group('stop', data.items, (row) => [
      row.id,
      stops.get(row.id) ?? row.name,
    ]),
    bookings: group('booking', data.bookings, (row) => [row.id, row.name]),
    booking_attachments: group(
      'attachment',
      data.booking_attachments,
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
      (row) => [row.trip_id, row.home_currency],
    ),
    budget_categories: group(
      'budget category',
      data.budget_categories ?? [],
      (row) => [row.category, row.category],
    ),
    overrides: group('booking budget override', data.overrides, (row) => [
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
    booking_links: group('booking link', data.booking_links, (row) => [
      JSON.stringify([row.booking_id, row.item_id]),
      `${bookings.get(row.booking_id) ?? row.booking_id} to ${stops.get(row.item_id) ?? row.item_id}`,
    ]),
    map: group('map', data.map ? [data.map] : [], () => ['map', 'map']),
  } satisfies Record<keyof TripBackup, Group>
}

function describe(label: string, names: string[]) {
  if (label === 'budget' || label === 'map' || label === 'trip details')
    return 'the ' + label
  const plural = label === 'budget category' ? 'budget categories' : label + 's'
  return `${names.length} ${names.length === 1 ? label : plural}`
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
      different.push(row.name)
  }
  for (const [id, row] of incoming.rows) {
    if (!local.rows.has(id)) added.push(row.name)
  }
  const lines: string[] = []
  if (removed.length)
    lines.push(
      `You will lose ${describe(local.label, removed)}: ${removed.join(', ')}.`,
    )
  if (different.length) {
    const subject = describe(local.label, different)
    const verb =
      different.length === 1 && local.label !== 'trip details'
        ? 'differs'
        : 'differ'
    lines.push(
      `${subject[0].toUpperCase() + subject.slice(1)} ${verb} on this device: ${different.join(', ')}.`,
    )
  }
  if (added.length)
    lines.push(
      `The backup adds ${describe(local.label, added)}: ${added.join(', ')}.`,
    )
  return lines
}

export function replacementQuestion(
  local: TripBackup,
  incoming: TripBackup,
  fileChanges: ReadonlySet<string>,
) {
  const before = groups(local)
  const after = groups(incoming)
  const lines = (Object.keys(before) as (keyof TripBackup)[]).flatMap((key) =>
    compare(
      before[key],
      after[key],
      key === 'booking_attachments' ? fileChanges : undefined,
    ),
  )
  if (!lines.length) return null
  return [
    'Replace the trip on this device?',
    `Device: “${local.trip.name}”`,
    `Backup: “${incoming.trip.name}”`,
    ...lines,
    'Choose Cancel to keep the trip on this device.',
  ].join('\n')
}

// Rates belong to the device. Restore only updates a pair when the backup has a newer rate.
export function rateQuestion(
  local: PersistedExchangeRateCache[],
  incoming: PersistedExchangeRateCache[],
) {
  const pair = (row: PersistedExchangeRateCache) =>
    row.base_currency + '/' + row.target_currency
  const existing = new Map(local.map((row) => [pair(row), row]))
  const updates = incoming.filter((row) => {
    const current = existing.get(pair(row))
    return (
      current &&
      current.fetched_at < row.fetched_at &&
      current.rate !== row.rate
    )
  })
  return updates.length
    ? `Update the exchange rates for ${updates.map(pair).join(', ')} from the backup?`
    : null
}
