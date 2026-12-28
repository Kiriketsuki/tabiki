import { ref, computed, watch } from 'vue'
import type { Cost, ItemType, Location } from '@/lib/trkip-format/types/day'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { toCurrencyCode } from '@/shared/currency-options'
import { noteLines } from '@/shared/note-lines'
import {
  costAmountText,
  decimalsAdvice,
  toMinorUnits,
} from '@/shared/stop-cost'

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

/** A number field holds text at first, a number later and "" when it is empty. */
type AmountInput = string | number | null

interface InitialValues {
  dayId: string
  name: string
  type: ItemType
  category: string
  timeStart: string
  timeEnd: string
  duration: number | null
  locationName: string
  costAmount: AmountInput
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

function readAmount(input: AmountInput): number | null {
  return input === null || input === '' ? null : Number(input)
}

function buildInitials(
  item?: PersistedItem,
  prefillDayId?: string,
  tripCurrency = '',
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
    costAmount: item?.cost ? costAmountText(item.cost) : null,
    costCurrency: item?.cost?.currency ?? tripCurrency,
    booked: item?.booked ?? false,
    notes: noteLines(item?.notes).text ?? '',
  }
}

export function useItemForm(
  item?: PersistedItem,
  prefillDayId?: string,
  tripCurrency = '',
) {
  const initial = buildInitials(item, prefillDayId, tripCurrency)

  const dayId = ref(initial.dayId)
  const name = ref(initial.name)
  const type = ref<ItemType>(initial.type)
  const category = ref(initial.category)
  const timeStart = ref(initial.timeStart)
  const timeEnd = ref(initial.timeEnd)
  const duration = ref<number | null>(initial.duration)
  const locationName = ref(initial.locationName)
  const costAmount = ref<AmountInput>(initial.costAmount)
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

  /** A price with an empty currency counts in the currency of the trip. */
  const priceCurrency = computed(
    () => toCurrencyCode(costCurrency.value) || toCurrencyCode(tripCurrency),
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
    const amount = readAmount(costAmount.value)
    if (amount !== null && amount < 0) {
      errs['costAmount'] = 'The price cannot be below 0.'
    } else if (amount && !priceCurrency.value) {
      errs['costAmount'] = 'Write the currency of the price, for example EUR.'
    } else if (amount && toMinorUnits(amount, priceCurrency.value) === null) {
      errs['costAmount'] = decimalsAdvice(priceCurrency.value)
    }
    return errs
  })

  const isCostChanged = computed(
    () =>
      readAmount(costAmount.value) !== readAmount(initial.costAmount) ||
      costCurrency.value !== initial.costCurrency,
  )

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
    cost: isCostChanged.value,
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

  /** The stop has a value that the short form does not show. */
  const hasRareValue =
    initial.category !== '' ||
    initial.costAmount !== null ||
    initial.booked ||
    initial.notes !== '' ||
    (initial.duration !== null &&
      initial.duration !==
        calcDurationMinutes(initial.timeStart, initial.timeEnd))

  function buildLocation(): Location | undefined {
    const place = locationName.value.trim()
    if (!place) return undefined
    return isSamePlace.value
      ? { ...item?.location, name: place }
      : { name: place }
  }

  /**
   * Rounds the cost to what the form can show. An edit leaves out a cost that the
   * person did not change, so half a cent from an old file stays half a cent.
   */
  function buildCost(): Cost | undefined {
    const amount = readAmount(costAmount.value)
    const currency = priceCurrency.value
    if (amount === null || !currency) return undefined
    const minorUnits = toMinorUnits(amount, currency)
    return minorUnits === null ? undefined : { amount: minorUnits, currency }
  }

  /** All fields of the form. An empty field is undefined. */
  function readForm(): ItemPayload {
    return {
      day_id: dayId.value,
      type: type.value,
      name: name.value,
      time_start: timeStart.value || undefined,
      time_end: timeEnd.value || undefined,
      duration: typeof duration.value === 'number' ? duration.value : undefined,
      location: buildLocation(),
      cost: buildCost(),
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
    hasRareValue,
    losesPlace,
    toPayload,
    toChanges,
    reset,
  }
}
