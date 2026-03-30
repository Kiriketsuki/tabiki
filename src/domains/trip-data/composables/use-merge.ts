import { ref, computed } from 'vue'
import type {
  MergePlan,
  DayConflict,
  DayResolution,
} from '@/domains/trip-data/types/import-types'

type SelectionState = 'keep' | 'discard'

export interface OverlapEntry {
  itemA: string
  itemB: string
  overlapStart: string
  overlapEnd: string
}

function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + (m ?? 0)
}

function computeOverlapBetween(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): { overlapStart: string; overlapEnd: string } | null {
  const startAm = timeToMinutes(startA)
  const endAm = timeToMinutes(endA)
  const startBm = timeToMinutes(startB)
  const endBm = timeToMinutes(endB)

  const overlapStart = Math.max(startAm, startBm)
  const overlapEnd = Math.min(endAm, endBm)

  if (overlapStart >= overlapEnd) return null

  const fmt = (mins: number) => {
    const h = Math.floor(mins / 60)
      .toString()
      .padStart(2, '0')
    const m = (mins % 60).toString().padStart(2, '0')
    return `${h}:${m}`
  }

  return { overlapStart: fmt(overlapStart), overlapEnd: fmt(overlapEnd) }
}

export function useMerge() {
  const selectionMap = ref<Map<string, SelectionState>>(new Map())
  const activeDayIndex = ref(0)
  const _plan = ref<MergePlan | null>(null)

  function initFromPlan(plan: MergePlan): void {
    _plan.value = plan
    activeDayIndex.value = 0

    const map = new Map<string, SelectionState>()
    for (const conflict of plan.conflictingDays) {
      for (const item of conflict.existingItems) {
        map.set(item.id, 'keep')
      }
      for (const item of conflict.incomingItems) {
        map.set(item.id, 'discard')
      }
    }
    selectionMap.value = map
  }

  function toggleItem(itemId: string): void {
    const current = selectionMap.value.get(itemId)
    if (current === undefined) return
    const next = new Map(selectionMap.value)
    next.set(itemId, current === 'keep' ? 'discard' : 'keep')
    selectionMap.value = next
  }

  function keepYours(): void {
    if (!_plan.value) return
    const conflict = activeConflict.value
    if (!conflict) return
    const next = new Map(selectionMap.value)
    for (const item of conflict.existingItems) next.set(item.id, 'keep')
    for (const item of conflict.incomingItems) next.set(item.id, 'discard')
    selectionMap.value = next
  }

  function takeIncoming(): void {
    if (!_plan.value) return
    const conflict = activeConflict.value
    if (!conflict) return
    const next = new Map(selectionMap.value)
    for (const item of conflict.existingItems) next.set(item.id, 'discard')
    for (const item of conflict.incomingItems) next.set(item.id, 'keep')
    selectionMap.value = next
  }

  function keepBoth(): void {
    if (!_plan.value) return
    const conflict = activeConflict.value
    if (!conflict) return
    const next = new Map(selectionMap.value)
    for (const item of conflict.existingItems) next.set(item.id, 'keep')
    for (const item of conflict.incomingItems) next.set(item.id, 'keep')
    selectionMap.value = next
  }

  function resetSelections(): void {
    if (!_plan.value) return
    const conflict = activeConflict.value
    if (!conflict) return
    const next = new Map(selectionMap.value)
    for (const item of conflict.existingItems) next.set(item.id, 'keep')
    for (const item of conflict.incomingItems) next.set(item.id, 'discard')
    selectionMap.value = next
  }

  function nextDay(): void {
    if (!_plan.value) return
    const max = _plan.value.conflictingDays.length - 1
    if (activeDayIndex.value < max) activeDayIndex.value++
  }

  function prevDay(): void {
    if (activeDayIndex.value > 0) activeDayIndex.value--
  }

  function isKept(itemId: string): boolean {
    return selectionMap.value.get(itemId) === 'keep'
  }

  function getOverlaps(): OverlapEntry[] {
    const conflict = activeConflict.value
    if (!conflict) return []

    const allItems = [
      ...conflict.existingItems.map((i) => ({
        id: i.id,
        time_start: i.time_start,
        time_end: i.time_end,
        name: i.name,
      })),
      ...conflict.incomingItems.map((i) => ({
        id: i.id,
        time_start: i.time_start,
        time_end: i.time_end,
        name: i.name,
      })),
    ].filter((i) => isKept(i.id) && i.time_start && i.time_end)

    const overlaps: OverlapEntry[] = []

    for (let i = 0; i < allItems.length; i++) {
      for (let j = i + 1; j < allItems.length; j++) {
        const a = allItems[i]
        const b = allItems[j]
        if (!a.time_start || !a.time_end || !b.time_start || !b.time_end)
          continue

        const result = computeOverlapBetween(
          a.time_start,
          a.time_end,
          b.time_start,
          b.time_end,
        )
        if (result) {
          overlaps.push({
            itemA: a.name,
            itemB: b.name,
            overlapStart: result.overlapStart,
            overlapEnd: result.overlapEnd,
          })
        }
      }
    }

    return overlaps
  }

  function buildResolutions(): Map<string, DayResolution> {
    if (!_plan.value) return new Map()

    const resolutions = new Map<string, DayResolution>()

    for (const conflict of _plan.value.conflictingDays) {
      const allExistingKept = conflict.existingItems.every(
        (i) => selectionMap.value.get(i.id) === 'keep',
      )
      const allIncomingDiscarded = conflict.incomingItems.every(
        (i) => selectionMap.value.get(i.id) === 'discard',
      )

      const allIncomingKept = conflict.incomingItems.every(
        (i) => selectionMap.value.get(i.id) === 'keep',
      )
      const allExistingDiscarded = conflict.existingItems.every(
        (i) => selectionMap.value.get(i.id) === 'discard',
      )

      if (allExistingKept && allIncomingDiscarded) {
        resolutions.set(conflict.date, 'keep-existing')
      } else if (allIncomingKept && allExistingDiscarded) {
        resolutions.set(conflict.date, 'take-incoming')
      } else {
        const keptIds = [
          ...conflict.existingItems
            .filter((i) => selectionMap.value.get(i.id) === 'keep')
            .map((i) => i.id),
          ...conflict.incomingItems
            .filter((i) => selectionMap.value.get(i.id) === 'keep')
            .map((i) => i.id),
        ]
        resolutions.set(conflict.date, { cherryPick: keptIds })
      }
    }

    return resolutions
  }

  const activeConflict = computed<DayConflict | null>(() => {
    if (!_plan.value) return null
    return _plan.value.conflictingDays[activeDayIndex.value] ?? null
  })

  const hasOverlaps = computed(() => getOverlaps().length > 0)

  const conflictCount = computed(() => _plan.value?.conflictingDays.length ?? 0)

  return {
    selectionMap,
    activeDayIndex,
    activeConflict,
    hasOverlaps,
    conflictCount,
    initFromPlan,
    toggleItem,
    keepYours,
    takeIncoming,
    keepBoth,
    resetSelections,
    nextDay,
    prevDay,
    isKept,
    getOverlaps,
    buildResolutions,
  }
}
