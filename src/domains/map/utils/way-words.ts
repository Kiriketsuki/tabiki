import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  RouteThreadDataset,
  RouteThreadTooltipData,
} from '../composables/use-route-layer'

const MODE_WORDS: Readonly<Record<string, string>> = {
  drive: 'By car',
  walk: 'On foot',
  transit: 'By train or bus',
}

function formatDistance(distanceM: number): string {
  if (distanceM >= 1000) {
    return `${(distanceM / 1000).toFixed(distanceM >= 10000 ? 0 : 1)} km`
  }
  return `${Math.round(distanceM)} m`
}

function formatDuration(durationS: number): string {
  const minutes = Math.max(1, Math.round(durationS / 60))
  if (minutes < 60) return `${minutes} min`

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes === 0
    ? `${hours} h`
    : `${hours} h ${remainingMinutes} min`
}

export function wayWords(route: RouteThreadTooltipData): string {
  return [
    MODE_WORDS[route.mode] ?? route.mode,
    formatDistance(route.distance_m),
    formatDuration(route.duration_s),
  ].join(' · ')
}

export function wayNote(route: RouteThreadTooltipData): string {
  if (route.stale) return 'Not up to date'
  return route.is_fallback ? 'Straight line, not the real way' : ''
}

/** A way across two days can start outside the map of the open day. */
export function waysForStops(
  dataset: RouteThreadDataset,
  items: readonly Pick<PersistedItem, 'id' | 'name'>[],
  visible: ReadonlySet<string>,
): ReadonlyMap<string, readonly string[]> {
  const names = new Map(items.map(({ id, name }) => [id, name]))
  const result = new Map<string, string[]>()
  function record(id: string, text: string) {
    const ways = result.get(id) ?? []
    ways.push(text)
    result.set(id, ways)
  }
  for (const way of dataset.tooltipByRouteId.values()) {
    const { from_item_id: from, to_item_id: to } = way
    const start = names.get(from) ?? 'another stop'
    const end = names.get(to) ?? 'another stop'
    const facts = [wayWords(way), wayNote(way)].filter(Boolean).join(' · ')
    if (visible.has(from)) record(from, `To ${end} · ${facts}`)
    else if (visible.has(to)) record(to, `From ${start} · ${facts}`)
    else record('', `From ${start} to ${end} · ${facts}`)
  }
  for (const { properties: link } of dataset.links) {
    record(
      link.from_item_id,
      `Straight line to ${names.get(link.to_item_id) ?? 'another stop'}`,
    )
  }
  return result
}
