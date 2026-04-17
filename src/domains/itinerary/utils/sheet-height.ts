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

export function sheetHeightForBucket(
  bucket: SheetDetent,
  viewportHeightPx: number,
): number {
  if (bucket === 'peek') return 96
  if (bucket === 'full') return viewportHeightPx
  return Math.round(viewportHeightPx * 0.55)
}
