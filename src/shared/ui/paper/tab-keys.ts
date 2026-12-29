/** The index among the enabled tabs, in the reading order of this group. */
export function tabByKey(
  event: KeyboardEvent,
  index: number,
  count: number,
): number | undefined {
  if (!count || event.altKey || event.ctrlKey || event.metaKey) return
  const group = event.currentTarget as HTMLElement
  const right = getComputedStyle(group).direction === 'rtl' ? -1 : 1
  const keys: Record<string, number> = {
    ArrowRight: index + right,
    ArrowLeft: index - right,
    Home: 0,
    End: count - 1,
  }
  if (!Object.hasOwn(keys, event.key)) return
  event.preventDefault()
  return (keys[event.key] + count) % count
}
