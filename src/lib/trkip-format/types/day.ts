export type ItemType =
  | 'activity'
  | 'meal'
  | 'transport'
  | 'stay'
  | 'shopping'
  | 'rest'

export interface Location {
  readonly name: string
  readonly address?: string
  readonly lat?: number
  readonly lng?: number
  readonly place_id?: string
  readonly [key: string]: unknown
}

export interface Cost {
  readonly amount: number
  readonly currency: string
  readonly [key: string]: unknown
}

export interface Item {
  readonly id: string
  readonly type: ItemType
  readonly name: string
  readonly time_start?: string
  readonly time_end?: string
  /** Duration in minutes. Unconstrained in F1.1 — no unit, minimum, or integer requirement enforced at the format layer. */
  readonly duration?: number
  readonly location?: Location
  readonly cost?: Cost
  readonly category?: string
  readonly booked?: boolean
  readonly [key: string]: unknown
}

export interface Day {
  readonly type: 'day'
  readonly format_version: string
  readonly trip: string
  readonly date: string
  readonly day_number: number
  readonly items: readonly Item[]
  readonly title?: string
  readonly cities?: readonly string[]
  readonly body: string
  readonly [key: string]: unknown
}
