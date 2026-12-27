import { ref, computed } from 'vue'
import type {
  ItemType,
  TripFolder,
  Trip,
  Day,
  Item,
  TripStatus,
} from '../../../lib/trkip-format'
import {
  generateItemId,
  generateTripSlug,
  serializeFolder,
  FORMAT_VERSION,
} from '../../../lib/trkip-format'

export type WizardStep = 'trip' | 'days' | 'items' | 'review'

export interface DestinationForm {
  name: string
  lat?: number
  lng?: number
  country?: string
}

export interface TripFormData {
  name: string
  slug: string
  start_date: string
  end_date: string
  home_currency: string
  destinations: DestinationForm[]
  status: string
}

export interface FormItem {
  id: string
  type: ItemType
  name: string
  time_start: string
  time_end: string
  duration: number | null
  category: string
  location: { name: string; address?: string } | null
  /** In minor units, as in the trip file. */
  cost: { amount: number; currency: string } | null
  booked: boolean
}

export interface FormDay {
  title: string
  cities: string[]
  items: FormItem[]
}

/** The words for the status of a trip. */
export const TRIP_STAGES: Readonly<Record<string, string>> = {
  planning: 'Planning',
  active: 'On the trip',
  completed: 'Finished',
}

const WIZARD_STEPS: WizardStep[] = ['trip', 'days', 'items', 'review']

function defaultTripData(): TripFormData {
  return {
    name: '',
    slug: '',
    start_date: '',
    end_date: '',
    home_currency: 'SGD',
    destinations: [],
    status: 'planning',
  }
}

function addDaysToDate(dateStr: string, days: number): string {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().split('T')[0]
}

export function useFormBuilder() {
  const wizardStep = ref<WizardStep>('trip')
  const tripData = ref<TripFormData>(defaultTripData())
  const daysData = ref<FormDay[]>([])

  function setWizardStep(step: WizardStep): void {
    wizardStep.value = step
  }

  function updateTrip(partial: Partial<TripFormData>): void {
    const updated = { ...tripData.value, ...partial }
    if (partial.name !== undefined && partial.slug === undefined) {
      updated.slug = generateTripSlug(partial.name)
    }
    tripData.value = updated
  }

  function addDestination(dest: DestinationForm): void {
    tripData.value = {
      ...tripData.value,
      destinations: [...tripData.value.destinations, { ...dest }],
    }
  }

  function removeDestination(index: number): void {
    tripData.value = {
      ...tripData.value,
      destinations: tripData.value.destinations.filter((_, i) => i !== index),
    }
  }

  function addDay(): void {
    const index = daysData.value.length
    daysData.value = [
      ...daysData.value,
      {
        title: `Day ${index + 1}`,
        cities: [],
        items: [],
      },
    ]
  }

  function removeDay(index: number): void {
    daysData.value = daysData.value.filter((_, i) => i !== index)
  }

  function addItem(dayIndex: number, item: Omit<FormItem, 'id'>): void {
    const id = generateItemId(item.name || 'item')
    const newItem: FormItem = { ...item, id }
    daysData.value = daysData.value.map((day, i) =>
      i === dayIndex ? { ...day, items: [...day.items, newItem] } : day,
    )
  }

  function removeItem(dayIndex: number, itemIndex: number): void {
    daysData.value = daysData.value.map((day, i) =>
      i === dayIndex
        ? { ...day, items: day.items.filter((_, j) => j !== itemIndex) }
        : day,
    )
  }

  function updateItem(
    dayIndex: number,
    itemIndex: number,
    partial: Partial<FormItem>,
  ): void {
    daysData.value = daysData.value.map((day, i) => {
      if (i !== dayIndex) return day
      return {
        ...day,
        items: day.items.map((item, j) =>
          j === itemIndex ? { ...item, ...partial } : item,
        ),
      }
    })
  }

  const canAdvance = computed<boolean>(() => {
    if (wizardStep.value === 'trip') {
      const d = tripData.value
      return (
        d.name.trim().length > 0 &&
        d.start_date.length > 0 &&
        d.end_date.length > 0 &&
        d.home_currency.length > 0
      )
    }
    return true
  })

  function serialize(): Map<string, string> {
    const slug = tripData.value.slug || generateTripSlug(tripData.value.name)

    const trip: Trip = {
      type: 'trip',
      format_version: FORMAT_VERSION,
      name: tripData.value.name,
      slug,
      start_date: tripData.value.start_date,
      end_date: tripData.value.end_date,
      home_currency: tripData.value.home_currency,
      destinations: tripData.value.destinations.map((d) => ({ ...d })),
      status: tripData.value.status as TripStatus,
      body: '',
    }

    const days: Day[] = daysData.value.map((formDay, index) => {
      const items: Item[] = formDay.items.map((formItem) => {
        const item: Item = {
          id: formItem.id,
          type: formItem.type,
          name: formItem.name,
          booked: formItem.booked,
        }
        if (formItem.time_start)
          Object.assign(item, { time_start: formItem.time_start })
        if (formItem.time_end)
          Object.assign(item, { time_end: formItem.time_end })
        if (formItem.duration !== null)
          Object.assign(item, { duration: formItem.duration })
        if (formItem.category)
          Object.assign(item, { category: formItem.category })
        if (formItem.location)
          Object.assign(item, { location: { ...formItem.location } })
        if (formItem.cost) Object.assign(item, { cost: { ...formItem.cost } })
        return item
      })

      const day: Day = {
        type: 'day',
        format_version: FORMAT_VERSION,
        trip: slug,
        date: addDaysToDate(tripData.value.start_date, index),
        day_number: index + 1,
        items,
        body: '',
      }
      if (formDay.title) Object.assign(day, { title: formDay.title })
      if (formDay.cities.length > 0)
        Object.assign(day, { cities: [...formDay.cities] })
      return day
    })

    const folder: TripFolder = { trip, days }
    return serializeFolder(folder)
  }

  function reset(): void {
    wizardStep.value = 'trip'
    tripData.value = defaultTripData()
    daysData.value = []
  }

  return {
    wizardStep,
    tripData,
    daysData,
    setWizardStep,
    updateTrip,
    addDestination,
    removeDestination,
    addDay,
    removeDay,
    addItem,
    removeItem,
    updateItem,
    canAdvance,
    serialize,
    reset,
    WIZARD_STEPS,
  }
}
