export type TransitMode = 'walk' | 'drive' | 'transit' | 'flight' | 'cycle'

export type RouteSource = 'ors' | 'haversine'

export interface RouteGeometryLineString {
  readonly type: 'LineString'
  readonly coordinates: readonly [number, number][]
  /** The places of both stops. The server moves the ends of the line to a road. */
  readonly ends?: readonly [
    readonly [number, number],
    readonly [number, number],
  ]
}

export interface PersistedRoute {
  readonly id: string
  readonly trip_id: string
  readonly from_item_id: string
  readonly to_item_id: string
  readonly from_day_id: string
  readonly to_day_id: string
  readonly mode: TransitMode
  readonly mode_override: boolean
  readonly distance_m: number
  readonly duration_s: number
  readonly geometry: RouteGeometryLineString | null
  readonly source: RouteSource
  readonly cross_day: boolean
  readonly stale: boolean
  readonly created_at: string
  readonly updated_at: string
}

export type RouteGapReason =
  | 'missing_from_coordinates'
  | 'missing_to_coordinates'
  | 'missing_both_coordinates'
  | 'geocoding_failed'

export interface RouteGap {
  readonly id: string
  readonly trip_id: string
  readonly from_item_id: string
  readonly to_item_id: string
  readonly from_day_id: string
  readonly to_day_id: string
  readonly from_item_name: string
  readonly to_item_name: string
  readonly cross_day: boolean
  readonly reason: RouteGapReason
}

export function makeRouteId(
  tripId: string,
  fromItemId: string,
  toItemId: string,
): string {
  return `${tripId}:${fromItemId}:${toItemId}`
}
