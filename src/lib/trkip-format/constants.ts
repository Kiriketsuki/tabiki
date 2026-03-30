import type { ItemType } from './types/day'
import type { TripStatus } from './types/trip'

export const FORMAT_VERSION = '1.0'

export const ITEM_TYPES: readonly ItemType[] = [
  'activity',
  'meal',
  'transport',
  'stay',
  'shopping',
  'rest',
] as const

export const TRIP_STATUSES: readonly TripStatus[] = [
  'planning',
  'active',
  'completed',
] as const

export const COMMON_CURRENCIES = new Set([
  'AED',
  'AUD',
  'BHD',
  'BRL',
  'CAD',
  'CHF',
  'CNY',
  'CZK',
  'DKK',
  'EUR',
  'GBP',
  'HKD',
  'HUF',
  'IDR',
  'ILS',
  'INR',
  'JPY',
  'KRW',
  'MXN',
  'MYR',
  'NOK',
  'NZD',
  'PHP',
  'PLN',
  'RON',
  'RUB',
  'SAR',
  'SEK',
  'SGD',
  'THB',
  'TRY',
  'TWD',
  'USD',
  'VND',
  'ZAR',
])

export const COMMON_CATEGORIES = [
  'sightseeing',
  'temple',
  'museum',
  'park',
  'beach',
  'shopping',
  'nightlife',
  'breakfast',
  'lunch',
  'dinner',
  'snack',
  'cafe',
  'flight',
  'train',
  'bus',
  'taxi',
  'walk',
  'hotel',
  'hostel',
  'airbnb',
] as const
