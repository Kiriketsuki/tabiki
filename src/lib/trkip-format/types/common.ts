export interface ValidationIssue {
  readonly code: string
  readonly message: string
  readonly severity: 'error' | 'warning'
  readonly field?: string
  readonly file?: string
  readonly line?: number
  readonly value?: unknown
}

export interface ValidationResult {
  readonly errors: readonly ValidationIssue[]
  readonly warnings: readonly ValidationIssue[]
}

export interface ParseResult<T> {
  readonly data: T | null
  readonly validation: ValidationResult
}

export type MapPinSource = 'user' | 'poi' | 'itinerary'

export interface MapPinLocation {
  readonly lat: number
  readonly lng: number
  readonly name?: string
  readonly address?: string
  readonly place_id?: string
}

export interface MapPoiCategory {
  readonly id: number
  readonly name: string
  readonly icon_url: string
}

export interface MapPoiTip {
  readonly id: string
  readonly text: string
  readonly created_at: string
}

export interface MapPoiHours {
  readonly open_now: boolean
  readonly display: string
}

export interface MapPoiEnrichment {
  readonly fsq_id: string
  readonly name: string
  readonly categories: readonly MapPoiCategory[]
  readonly rating?: number
  readonly price?: 1 | 2 | 3 | 4
  readonly hours?: MapPoiHours
  readonly photo_url?: string
  readonly tips_count?: number
  readonly tips?: readonly MapPoiTip[]
  readonly fetched_at: string
}

export interface MapPin {
  readonly id: string
  readonly trip_id: string
  readonly source: MapPinSource
  readonly day_id: string | null
  readonly sort_order: number | null
  readonly location: MapPinLocation
  readonly poi_data: MapPoiEnrichment | null
  readonly created_at: string
  readonly updated_at: string
}

export type MapTileRegionStatus =
  | 'remote'
  | 'downloading'
  | 'available'
  | 'expired'

export interface MapTileRegion {
  readonly id: string
  readonly trip_id: string
  readonly name: string
  readonly bbox: readonly [number, number, number, number]
  readonly zoom_min: number
  readonly zoom_max: number
  readonly pmtiles_url: string
  readonly bytes_estimate: number
  readonly status: MapTileRegionStatus
  readonly downloaded_at: string | null
  readonly expires_at: string
}

export interface TripMapBlock {
  readonly pins: readonly MapPin[]
  readonly tile_regions: readonly MapTileRegion[]
  readonly poi_cache: Record<string, MapPoiEnrichment>
}

export interface TripFolder {
  readonly trip: import('./trip').Trip
  readonly days: readonly import('./day').Day[]
}
