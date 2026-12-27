import {
  inject,
  onBeforeUnmount,
  provide,
  shallowRef,
  watch,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'

/** The places beside the list of an open day that wait for the map. */
export interface DayMapSpace {
  readonly map: HTMLElement
  readonly margin: HTMLElement
}

interface DayMap {
  /** The open day that shows its way beside the list. */
  readonly stripDayId: Readonly<Ref<string | null>>
  readonly space: ShallowRef<DayMapSpace | null>
}

const DAY_MAP_KEY: InjectionKey<DayMap> = Symbol('day-map')

export function provideDayMap(
  stripDayId: Readonly<Ref<string | null>>,
): ShallowRef<DayMapSpace | null> {
  const space = shallowRef<DayMapSpace | null>(null)
  provide(DAY_MAP_KEY, { stripDayId, space })
  return space
}

/** One map moves between the page and the open day, so it never loads twice. */
export function useDayMapSpace(
  map: Readonly<Ref<HTMLElement | null>>,
  margin: Readonly<Ref<HTMLElement | null>>,
): Readonly<Ref<string | null>> {
  const dayMap = inject(DAY_MAP_KEY, null)
  if (!dayMap) return shallowRef(null)

  let own: DayMapSpace | null = null
  const leave = () => {
    if (dayMap.space.value === own) dayMap.space.value = null
    own = null
  }
  watch(
    [map, margin],
    ([mapSpace, marginSpace]) => {
      if (!mapSpace || !marginSpace) return leave()
      own = { map: mapSpace, margin: marginSpace }
      dayMap.space.value = own
    },
    { flush: 'post' },
  )
  onBeforeUnmount(leave)
  return dayMap.stripDayId
}
