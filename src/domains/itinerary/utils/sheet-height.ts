import type { SheetDetent } from '@/shared/stores/preferences-store'

export function sheetBucketForHeight(
  heightPx: number,
  viewportHeightPx: number,
): SheetDetent {
  const safeViewportHeight = Math.max(1, viewportHeightPx)
  const ratio = heightPx / safeViewportHeight

  if (ratio <= 0.2) return 'peek'
  if (ratio < 0.75) return 'half'
  return 'full'
}

/** Two closed days, in the text size of the person. */
const SMALLEST_LIST_REM = 7
/** A lower map shows no useful part of a trip. */
const USEFUL_MAP_PX = 64

export interface SheetSpace {
  /** The room for the map and the sheet together. */
  readonly viewportPx: number
  /** The sheet at its largest. Only the handle stays above it. */
  readonly fullPx: number
  /** The tabs above the list. */
  readonly tabsPx: number
  /** The size of one rem, which grows with the text of the phone. */
  readonly remPx: number
}

/**
 * The height before a person moves the sheet. The list always has room for two
 * days. The map goes when it has no useful room beside them.
 */
export function startSheetHeight(space: SheetSpace): number {
  const { viewportPx, fullPx, tabsPx, remPx } = space
  const sheetPx = Math.max(
    sheetHeightForBucket('half', viewportPx),
    Math.ceil(tabsPx + SMALLEST_LIST_REM * remPx),
  )
  return viewportPx - sheetPx < USEFUL_MAP_PX ? fullPx : sheetPx
}

export function sheetHeightForBucket(
  bucket: SheetDetent,
  viewportHeightPx: number,
): number {
  if (bucket === 'peek') return 96
  if (bucket === 'full') return viewportHeightPx
  return Math.round(viewportHeightPx * 0.55)
}
