import { ref } from 'vue'

export function useDayExpansion() {
  const expandedIds = ref<Set<string>>(new Set())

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
    toggle,
    expand,
    collapse,
    expandAll,
    collapseAll,
    isExpanded,
  }
}
