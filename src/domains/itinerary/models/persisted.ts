import type { ItemType, Location, Cost } from '@/lib/trkip-format/types/day'

export interface PersistedItem {
  readonly id: string
  readonly day_id: string
  readonly type: ItemType
  readonly name: string
  readonly time_start?: string
  readonly time_end?: string
  readonly duration?: number
  readonly location?: Location
  readonly cost?: Cost
  readonly category?: string
  readonly booked?: boolean
  readonly sort_order: number
  readonly [key: string]: unknown
}
