export function prefersReducedMotion(): boolean {
  return (
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ??
    false
  )
}

export function cameraDuration(kind: 'travel' | 'orient'): number {
  if (prefersReducedMotion()) return 0
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(`--motion-camera-${kind}`)
    .trim()
  const duration = Number.parseFloat(value)
  if (!Number.isFinite(duration)) return 0
  return value.endsWith('ms') ? duration : duration * 1000
}
