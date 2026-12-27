import { ref, computed, watch } from 'vue'
import type { ItemType, Location } from '@/lib/trkip-format/types/day'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

export interface ItemPayload {
  readonly day_id: PersistedItem['day_id']
  readonly type: PersistedItem['type']
  readonly name: PersistedItem['name']
  readonly time_start?: PersistedItem['time_start']
  readonly time_end?: PersistedItem['time_end']
  readonly duration?: PersistedItem['duration']
  readonly location?: PersistedItem['location']
  readonly cost?: PersistedItem['cost']
  readonly category?: PersistedItem['category']
  readonly booked?: PersistedItem['booked']
  readonly notes?: PersistedItem['notes']
}

interface InitialValues {
  dayId: string
  name: string
  type: ItemType
  category: string
  timeStart: string
  timeEnd: string
  duration: number | null
  locationName: string
  costAmount: number | null
  costCurrency: string
  booked: boolean
  notes: string
}

function parseTimeToMinutes(time: string): number | null {
  const match = time.match(/^(\d{1,2}):(\d{2})/)
  if (!match) return null
  const h = parseInt(match[1], 10)
  const m = parseInt(match[2], 10)
  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return h * 60 + m
}

function calcDurationMinutes(start: string, end: string): number | null {
  const s = parseTimeToMinutes(start)
  const e = parseTimeToMinutes(end)
  if (s === null || e === null) return null
  const diff = e - s
  return diff > 0 ? diff : null
}

const normalize = (place: string): string =>
  place.trim().replace(/\s+/g, ' ').toLowerCase()

/** What stays of an object after the removal of its empty fields. */
const withoutEmpty = (values: ItemPayload): ItemPayload =>
  Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as unknown as ItemPayload

function buildInitials(
  item?: PersistedItem,
  prefillDayId?: string,
): InitialValues {
  return {
    dayId: item?.day_id ?? prefillDayId ?? '',
    name: item?.name ?? '',
    type: item?.type ?? 'activity',
    category: item?.category ?? '',
    timeStart: item?.time_start ?? '',
    timeEnd: item?.time_end ?? '',
    duration: item?.duration ?? null,
    locationName: item?.location?.name ?? '',
    costAmount: item?.cost?.amount ?? null,
    costCurrency: item?.cost?.currency ?? '',
    booked: item?.booked ?? false,
    notes: item?.notes ?? '',
  }
}

export function useItemForm(item?: PersistedItem, prefillDayId?: string) {
  const initial = buildInitials(item, prefillDayId)

  const dayId = ref(initial.dayId)
  const name = ref(initial.name)
  const type = ref<ItemType>(initial.type)
  const category = ref(initial.category)
  const timeStart = ref(initial.timeStart)
  const timeEnd = ref(initial.timeEnd)
  const duration = ref<number | null>(initial.duration)
  const locationName = ref(initial.locationName)
  const costAmount = ref<number | null>(initial.costAmount)
  const costCurrency = ref(initial.costCurrency)
  const booked = ref(initial.booked)
  const notes = ref(initial.notes)

  // Track whether duration was set manually so auto-calc doesn't clobber it
  let suppressDurationWatch = false
  const durationIsManual = ref(false)

  watch(
    duration,
    () => {
      if (!suppressDurationWatch) durationIsManual.value = true
    },
    { flush: 'sync' },
  )

  watch(
    [timeStart, timeEnd],
    ([start, end]) => {
      if (durationIsManual.value || !start || !end) return
      const calc = calcDurationMinutes(start, end)
      if (calc !== null) {
        suppressDurationWatch = true
        duration.value = calc
        suppressDurationWatch = false
      }
    },
    { flush: 'sync' },
  )

  const errors = computed<Record<string, string>>(() => {
    const errs: Record<string, string> = {}
    if (!dayId.value) errs['dayId'] = 'Choose a day.'
    if (!name.value.trim()) errs['name'] = 'Give the stop a name.'
    if (timeStart.value && timeEnd.value) {
      const s = parseTimeToMinutes(timeStart.value)
      const e = parseTimeToMinutes(timeEnd.value)
      if (s !== null && e !== null && e <= s) {
        errs['timeEnd'] = 'The end must be later than the start.'
      }
    }
    if (costAmount.value !== null && costAmount.value < 0) {
      errs['costAmount'] = 'The price cannot be below 0.'
    }
    return errs
  })

  const isValid = computed(() => Object.keys(errors.value).length === 0)

  /** Which fields the person changed since the form opened. */
  const changed = computed<Record<keyof ItemPayload, boolean>>(() => ({
    day_id: dayId.value !== initial.dayId,
    name: name.value !== initial.name,
    type: type.value !== initial.type,
    category: category.value !== initial.category,
    time_start: timeStart.value !== initial.timeStart,
    time_end: timeEnd.value !== initial.timeEnd,
    duration: duration.value !== initial.duration,
    location: locationName.value !== initial.locationName,
    cost:
      costAmount.value !== initial.costAmount ||
      costCurrency.value !== initial.costCurrency,
    booked: booked.value !== initial.booked,
    notes: notes.value !== initial.notes,
  }))

  const isDirty = computed(() => Object.values(changed.value).includes(true))

  const isSamePlace = computed(
    () => normalize(locationName.value) === normalize(initial.locationName),
  )

  /** The saved address and coordinates belong to the old place only. */
  const losesPlace = computed(() => {
    const { address, lat, lng, place_id: placeId } = item?.location ?? {}
    const isKnown = [address, lat, lng, placeId].some((part) => part != null)
    return isKnown && !isSamePlace.value
  })

  const canSave = computed(() => isDirty.value && isValid.value)

  function buildLocation(): Location | undefined {
    const place = locationName.value.trim()
    if (!place) return undefined
    return isSamePlace.value
      ? { ...item?.location, name: place }
      : { name: place }
  }

  /** All fields of the form. An empty field is undefined. */
  function readForm(): ItemPayload {
    // An empty number field holds "" and not null.
    const isAmount = typeof costAmount.value === 'number'
    return {
      day_id: dayId.value,
      type: type.value,
      name: name.value,
      time_start: timeStart.value || undefined,
      time_end: timeEnd.value || undefined,
      duration: typeof duration.value === 'number' ? duration.value : undefined,
      location: buildLocation(),
      cost:
        isAmount && costCurrency.value
          ? { amount: costAmount.value as number, currency: costCurrency.value }
          : undefined,
      category: category.value || undefined,
      booked: booked.value,
      notes: notes.value || undefined,
    }
  }

  /** A new stop. */
  const toPayload = (): ItemPayload => withoutEmpty(readForm())

  /**
   * An edit of a saved stop holds only what the person changed, because the stop
   * has fields that this form does not show. Undefined empties a field.
   */
  function toChanges(): Partial<ItemPayload> {
    return Object.fromEntries(
      Object.entries(readForm()).filter(
        ([field]) => changed.value[field as keyof ItemPayload],
      ),
    )
  }

  function reset(): void {
    dayId.value = initial.dayId
    name.value = initial.name
    type.value = initial.type
    category.value = initial.category
    timeStart.value = initial.timeStart
    timeEnd.value = initial.timeEnd
    suppressDurationWatch = true
    duration.value = initial.duration
    suppressDurationWatch = false
    durationIsManual.value = false
    locationName.value = initial.locationName
    costAmount.value = initial.costAmount
    costCurrency.value = initial.costCurrency
    booked.value = initial.booked
    notes.value = initial.notes
  }

  return {
    dayId,
    name,
    type,
    category,
    timeStart,
    timeEnd,
    duration,
    locationName,
    costAmount,
    costCurrency,
    booked,
    notes,
    errors,
    isValid,
    isDirty,
    canSave,
    losesPlace,
    toPayload,
    toChanges,
    reset,
  }
}
