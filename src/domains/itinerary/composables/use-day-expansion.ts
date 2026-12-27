import { ref } from 'vue'

export type DayExpansion = ReturnType<typeof useDayExpansion>

export function useDayExpansion() {
  const expandedIds = ref<Set<string>>(new Set())
  /** The plan opens a day by itself only once, so a closed day stays closed. */
  const openedByPlan = ref<string | null>(null)

  function toggle(dayId: string): void {
    const next = new Set(expandedIds.value)
    if (next.has(dayId)) {
      next.delete(dayId)
    } else {
      next.add(dayId)
    }
    expandedIds.value = next
  }

  function expand(dayId: string): void {
    if (expandedIds.value.has(dayId)) return
    expandedIds.value = new Set([...expandedIds.value, dayId])
  }

  function collapse(dayId: string): void {
    if (!expandedIds.value.has(dayId)) return
    const next = new Set(expandedIds.value)
    next.delete(dayId)
    expandedIds.value = next
  }

  function expandAll(dayIds: string[]): void {
    expandedIds.value = new Set(dayIds)
  }

  function collapseAll(): void {
    expandedIds.value = new Set()
  }

  function isExpanded(dayId: string): boolean {
    return expandedIds.value.has(dayId)
  }

  return {
    expandedIds,
    openedByPlan,
    toggle,
    expand,
    collapse,
    expandAll,
    collapseAll,
    isExpanded,
  }
}
