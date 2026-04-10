import type { TripMapBlock } from './common'
import type { Booking } from './booking'

export type TripStatus = 'planning' | 'active' | 'completed'

export interface Destination {
  readonly name: string
  readonly lat: number
  readonly lng: number
  readonly country?: string
  readonly [key: string]: unknown
}

export interface Trip {
  readonly type: 'trip'
  readonly format_version: string
  readonly name: string
  readonly slug: string
  readonly start_date: string
  readonly end_date: string
  readonly home_currency: string
  readonly destinations: readonly Destination[]
  readonly bookings?: readonly Booking[]
  readonly status?: TripStatus
  readonly map?: TripMapBlock
  readonly body: string
  readonly [key: string]: unknown
}
