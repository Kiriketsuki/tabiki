import type { FixableStop } from './fixed-stops'

export interface MovableStop extends FixableStop {
  readonly id: string
  readonly sort_order: number
  readonly time_start?: string
  readonly time_end?: string
  readonly duration?: number
  /** True hides the stop from the rule. The app reads it from the extra fields. */
  readonly skipped?: unknown
}

/** Minutes east of UTC at the start and at the end of a stop. */
export interface StopOffsets {
  readonly start: number
  readonly end: number
}

/** A timed stop on one scale of minutes, so that zones do not matter. */
export interface Block {
  readonly stop: MovableStop
  readonly start: number
  readonly end: number
  /** True without an end time and a duration. The end is then the start. */
  readonly isOpen: boolean
  readonly offsets: StopOffsets
}

export const MINUTES_PER_DAY = 24 * 60

const SAME_ZONE: StopOffsets = { start: 0, end: 0 }

/** The timed stops in their real order, without the skipped ones. */
export function toBlocks(
  stops: readonly MovableStop[],
  utcOffsets: ReadonlyMap<string, StopOffsets> = new Map(),
): readonly Block[] {
  return stops
    .filter((stop) => stop.skipped !== true)
    .flatMap((stop) => toBlock(stop, utcOffsets.get(stop.id) ?? SAME_ZONE))
    .sort((a, b) => a.start - b.start || a.stop.sort_order - b.stop.sort_order)
}

/** The time (HH:MM) on a clock with this offset. */
export function clockTime(minutes: number, offset: number): string {
  const local = modulo(minutes + offset, MINUTES_PER_DAY)
  const hours = String(Math.floor(local / 60)).padStart(2, '0')
  return `${hours}:${String(local % 60).padStart(2, '0')}`
}

function toBlock(stop: MovableStop, offsets: StopOffsets): readonly Block[] {
  if (!stop.time_start) return []
  const start = minutesOf(stop.time_start) - offsets.start
  const isOpen = !stop.time_end && !stop.duration
  const end = stop.time_end
    ? firstFrom(start, minutesOf(stop.time_end) - offsets.end)
    : start + (stop.duration ?? 0)
  return [{ stop, start, end, isOpen, offsets }]
}

/** An end time that is earlier than the start belongs to the next day. */
function firstFrom(start: number, end: number): number {
  return start + modulo(end - start, MINUTES_PER_DAY)
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function modulo(value: number, size: number): number {
  return ((value % size) + size) % size
}
