import { ref, computed } from 'vue'
import type {
  MergePlan,
  MergeSide,
  DayChoice,
  DayConflict,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'

type SelectionState = 'keep' | 'discard'
type Selection = Map<string, SelectionState>

/** The same stop ID can be on both sides, so a key names the side too. */
export const stopKey = (side: MergeSide, itemId: string): string =>
  `${side}:${itemId}`

function selectSides(
  { existingItems, incomingItems }: DayConflict,
  yours: SelectionState,
  incoming: SelectionState,
): [string, SelectionState][] {
  return [
    ...existingItems.map((item): [string, SelectionState] => [
      stopKey('yours', item.id),
      yours,
    ]),
    ...incomingItems.map((item): [string, SelectionState] => [
      stopKey('incoming', item.id),
      incoming,
    ]),
  ]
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
  const selectionMap = ref<Selection>(new Map())
  // Without own stops, "Take incoming" and "Keep both" select the same stops.
  // Only "Take incoming" also takes the title and the notes of the file.
  const takenDates = ref<ReadonlySet<string>>(new Set())
  const activeDayIndex = ref(0)
  const _plan = ref<MergePlan | null>(null)

  function initFromPlan(plan: MergePlan): void {
    _plan.value = plan
    activeDayIndex.value = 0
    takenDates.value = new Set()

    selectionMap.value = new Map(
      plan.conflictingDays.flatMap((conflict) =>
        selectSides(conflict, 'keep', 'discard'),
      ),
    )
  }

  function toggleItem(side: MergeSide, itemId: string): void {
    const key = stopKey(side, itemId)
    const current = selectionMap.value.get(key)
    if (current === undefined) return
    selectionMap.value = new Map(selectionMap.value).set(
      key,
      current === 'keep' ? 'discard' : 'keep',
    )
  }

  function selectActiveDay(
    yours: SelectionState,
    incoming: SelectionState,
  ): void {
    const conflict = activeConflict.value
    if (!conflict) return
    selectionMap.value = new Map([
      ...selectionMap.value,
      ...selectSides(conflict, yours, incoming),
    ])
    const otherDates = [...takenDates.value].filter(
      (date) => date !== conflict.date,
    )
    takenDates.value = new Set(
      yours === 'discard' ? [...otherDates, conflict.date] : otherDates,
    )
  }

  const keepYours = (): void => selectActiveDay('keep', 'discard')
  const takeIncoming = (): void => selectActiveDay('discard', 'keep')
  const keepBoth = (): void => selectActiveDay('keep', 'keep')
  const resetSelections = keepYours

  function nextDay(): void {
    if (!_plan.value) return
    const max = _plan.value.conflictingDays.length - 1
    if (activeDayIndex.value < max) activeDayIndex.value++
  }

  function prevDay(): void {
    if (activeDayIndex.value > 0) activeDayIndex.value--
  }

  function isKept(side: MergeSide, itemId: string): boolean {
    return selectionMap.value.get(stopKey(side, itemId)) === 'keep'
  }

  function getOverlaps(): OverlapEntry[] {
    const conflict = activeConflict.value
    if (!conflict) return []

    const allItems = [
      ...conflict.existingItems.filter((i) => isKept('yours', i.id)),
      ...conflict.incomingItems.filter((i) => isKept('incoming', i.id)),
    ]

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

  function chooseDay(conflict: DayConflict): DayChoice {
    const { existingItems, incomingItems } = conflict
    const yours = existingItems
      .map((item) => item.id)
      .filter((id) => isKept('yours', id))
    const incoming = incomingItems
      .map((item) => item.id)
      .filter((id) => isKept('incoming', id))

    const isFileDay =
      yours.length === 0 && incoming.length === incomingItems.length
    const canBeFileDay =
      existingItems.length > 0 || takenDates.value.has(conflict.date)

    if (isFileDay && canBeFileDay) return 'take-incoming'
    if (yours.length === existingItems.length && incoming.length === 0) {
      return 'keep-existing'
    }
    return { yours, incoming }
  }

  function buildChoices(): Map<string, DayChoice> {
    return new Map(
      (_plan.value?.conflictingDays ?? []).map((conflict) => [
        conflict.date,
        chooseDay(conflict),
      ]),
    )
  }

  /** A day needs a stop, unless the person takes a file day that has none. */
  const emptyDayIndex = computed(() =>
    [...buildChoices().values()].findIndex(
      (choice) =>
        typeof choice === 'object' &&
        choice.yours.length + choice.incoming.length === 0,
    ),
  )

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
    emptyDayIndex,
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
    buildChoices,
  }
}
