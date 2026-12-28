import { computed, ref, shallowRef } from 'vue'
import type {
  MergePlan,
  MergeSide,
  DayChoice,
  DayConflict,
  OverlapEntry,
} from '@/domains/trip-data/types/import-types'
import {
  compareStops,
  type StopRow,
} from '@/domains/trip-data/services/compare-stops'
import { daysWithItems } from '@/domains/trip-data/services/merge-service'

type SelectionState = 'keep' | 'discard'
type Selection = Map<string, SelectionState>

/** The same stop ID can be on both sides, so a key names the side too. */
export const stopKey = (side: MergeSide, itemId: string): string =>
  `${side}:${itemId}`

/** An equal stop has no choice, because it stays in each case. */
function selectSides(
  rows: readonly StopRow[],
  yours: SelectionState,
  incoming: SelectionState,
): [string, SelectionState][] {
  const choices = rows.filter((row) => !row.isSame)
  const select = (
    side: MergeSide,
    state: SelectionState,
  ): [string, SelectionState][] =>
    choices.flatMap((row) => {
      const stop = row[side]
      return stop ? [[stopKey(side, stop.id), state]] : []
    })
  return [...select('yours', yours), ...select('incoming', incoming)]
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
  // The days where "Take incoming" was the last choice. Only this button takes the
  // title and the notes of the file, or a file day that has no stops.
  const takenDates = ref<ReadonlySet<string>>(new Set())
  const activeDayIndex = ref(0)
  const _plan = shallowRef<MergePlan | null>(null)
  const rowsByDate = computed(
    () =>
      new Map(
        (_plan.value?.conflictingDays ?? []).map((conflict) => [
          conflict.date,
          compareStops(conflict.existingItems, conflict.incomingItems),
        ]),
      ),
  )
  const rowsOf = (date: string): readonly StopRow[] =>
    rowsByDate.value.get(date) ?? []

  function initFromPlan(plan: MergePlan): void {
    _plan.value = plan
    activeDayIndex.value = 0
    takenDates.value = new Set()

    selectionMap.value = new Map(
      plan.conflictingDays.flatMap((conflict) =>
        selectSides(rowsOf(conflict.date), 'keep', 'discard'),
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
    markTaken(false)
  }

  function selectActiveDay(
    yours: SelectionState,
    incoming: SelectionState,
  ): void {
    const conflict = activeConflict.value
    if (!conflict) return
    selectionMap.value = new Map([
      ...selectionMap.value,
      ...selectSides(rowsOf(conflict.date), yours, incoming),
    ])
    markTaken(yours === 'discard')
  }

  function markTaken(isTaken: boolean): void {
    const active = activeConflict.value?.date
    if (!active) return
    const others = [...takenDates.value].filter((date) => date !== active)
    takenDates.value = new Set(isTaken ? [...others, active] : others)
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

    const { yours, incoming } = keptStops(conflict.date)
    const allItems = [...yours, ...incoming]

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

  /** An equal stop counts once, on the side of the person. */
  function keptStops(date: string) {
    const rows = rowsOf(date)
    return {
      yours: rows.flatMap(({ isSame, yours }) =>
        yours && (isSame || isKept('yours', yours.id)) ? [yours] : [],
      ),
      incoming: rows.flatMap(({ isSame, incoming }) =>
        incoming && !isSame && isKept('incoming', incoming.id)
          ? [incoming]
          : [],
      ),
    }
  }

  function chooseDay({ date, existingItems }: DayConflict): DayChoice {
    if (takenDates.value.has(date)) return 'take-incoming'

    const kept = keptStops(date)
    const yours = kept.yours.map((item) => item.id)
    const incoming = kept.incoming.map((item) => item.id)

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

  const activeRows = computed(() => rowsOf(activeConflict.value?.date ?? ''))

  /** One changed stop counts once, also when it has a box on each side. */
  const stopCounts = computed(() => {
    if (!_plan.value) return { same: 0, different: 0 }
    const { existing, unchangedDays } = _plan.value
    const unchanged = new Set(unchangedDays)
    const rows = [...rowsByDate.value.values()].flat()
    const same = rows.filter((row) => row.isSame).length
    const unchangedStops = daysWithItems(existing)
      .filter(({ day }) => unchanged.has(day.date))
      .flatMap(({ items }) => items)
    return {
      same: same + unchangedStops.length,
      different: rows.length - same,
    }
  })

  const hasOverlaps = computed(() => getOverlaps().length > 0)

  const conflictCount = computed(() => _plan.value?.conflictingDays.length ?? 0)

  return {
    selectionMap,
    activeDayIndex,
    activeConflict,
    activeRows,
    stopCounts,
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
