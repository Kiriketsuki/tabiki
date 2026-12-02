export function prefersReducedMotion(): boolean {
  return (
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ??
    false
  )
}

export function cameraDuration(kind: 'travel' | 'orient'): number {
  if (prefersReducedMotion()) return 0
  const value = getComputedStyle(document.documentElement).getPropertyValue(
    `--motion-camera-${kind}`,
  )
  return Number.parseFloat(value) || 0
}
