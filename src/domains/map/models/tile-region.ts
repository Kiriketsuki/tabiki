export type TileRegionStatus =
  | 'remote'
  | 'downloading'
  | 'available'
  | 'expired'

export interface TileRegion {
  readonly id: string
  readonly trip_id: string
  readonly name: string
  readonly bbox: [number, number, number, number]
  readonly zoom_min: number
  readonly zoom_max: number
  readonly pmtiles_url: string
  readonly bytes_estimate: number
  readonly status: TileRegionStatus
  readonly downloaded_at: string | null
  readonly expires_at: string
}
