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
  readonly notes?: string
  readonly sort_order: number
  /**
   * Index signature for `.trkip` format extensibility — allows future fields
   * from imported trip files without requiring a schema migration. Type safety
   * for known fields is enforced by the explicit declarations above; this
   * escape hatch only applies to dynamically-keyed access.
   */
  readonly [key: string]: unknown
}
