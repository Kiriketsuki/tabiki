export type PinSource = 'user' | 'poi' | 'itinerary'

export interface PinLocation {
  readonly lat: number
  readonly lng: number
  readonly name?: string
  readonly address?: string
  readonly place_id?: string
}

export interface PoiCategory {
  readonly id: number
  readonly name: string
  readonly icon_url: string
}

export interface PoiTip {
  readonly id: string
  readonly text: string
  readonly created_at: string
}

export interface PoiHours {
  readonly open_now: boolean
  readonly display: string
}

export interface PoiEnrichment {
  readonly fsq_id: string
  readonly name: string
  readonly categories: readonly PoiCategory[]
  readonly rating?: number
  readonly price?: 1 | 2 | 3 | 4
  readonly hours?: PoiHours
  readonly photo_url?: string
  readonly tips_count?: number
  readonly tips?: readonly PoiTip[]
  readonly fetched_at: string
}

export interface PersistedPin {
  readonly id: string
  readonly trip_id: string
  readonly source: PinSource
  readonly day_id: string | null
  readonly sort_order: number | null
  readonly location: PinLocation
  readonly poi_data: PoiEnrichment | null
  readonly created_at: string
  readonly updated_at: string
}
