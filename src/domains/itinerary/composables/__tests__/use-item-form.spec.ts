import { describe, it, expect } from 'vitest'
import { useItemForm } from '../useItemForm'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

const baseItem: PersistedItem = {
  id: 'item-1',
  day_id: 'day-42',
  type: 'meal',
  name: 'Dinner at Trattoria',
  time_start: '19:00',
  time_end: '21:00',
  duration: 120,
  location: { name: 'Trattoria Roma' },
  cost: { amount: 4550, currency: 'EUR' },
  category: 'dining',
  booked: true,
  sort_order: 0,
  notes: 'Window seat requested',
}

describe('useItemForm — create mode defaults', () => {
  it('defaults type to activity', () => {
    const { type } = useItemForm()
    expect(type.value).toBe('activity')
  })

  it('defaults booked to false', () => {
    const { booked } = useItemForm()
    expect(booked.value).toBe(false)
  })

  it('defaults all string fields to empty string', () => {
    const {
      dayId,
      name,
      category,
      timeStart,
      timeEnd,
      locationName,
      costCurrency,
      notes,
    } = useItemForm()
    expect(dayId.value).toBe('')
    expect(name.value).toBe('')
    expect(category.value).toBe('')
    expect(timeStart.value).toBe('')
    expect(timeEnd.value).toBe('')
    expect(locationName.value).toBe('')
    expect(costCurrency.value).toBe('')
    expect(notes.value).toBe('')
  })

  it('defaults numeric nullable fields to null', () => {
    const { duration, costAmount } = useItemForm()
    expect(duration.value).toBeNull()
    expect(costAmount.value).toBeNull()
  })
})

describe('useItemForm — edit mode pre-population', () => {
  it('pre-fills all scalar fields from PersistedItem', () => {
    const {
      dayId,
      name,
      type,
      category,
      timeStart,
      timeEnd,
      duration,
      booked,
      notes,
    } = useItemForm(baseItem)
    expect(dayId.value).toBe('day-42')
    expect(name.value).toBe('Dinner at Trattoria')
    expect(type.value).toBe('meal')
    expect(category.value).toBe('dining')
    expect(timeStart.value).toBe('19:00')
    expect(timeEnd.value).toBe('21:00')
    expect(duration.value).toBe(120)
    expect(booked.value).toBe(true)
    expect(notes.value).toBe('Window seat requested')
  })

  it('pre-fills location name from nested object', () => {
    const { locationName } = useItemForm(baseItem)
    expect(locationName.value).toBe('Trattoria Roma')
  })

  it('pre-fills cost amount and currency from nested object', () => {
    const { costAmount, costCurrency } = useItemForm(baseItem)
    expect(costAmount.value).toBe('45.50')
    expect(costCurrency.value).toBe('EUR')
  })
})

describe('useItemForm — pre-filled dayId in create mode', () => {
  it('sets dayId from prefillDayId when no item provided', () => {
    const { dayId } = useItemForm(undefined, 'day-99')
    expect(dayId.value).toBe('day-99')
  })

  it('item day_id takes precedence over prefillDayId', () => {
    const { dayId } = useItemForm(baseItem, 'day-99')
    expect(dayId.value).toBe('day-42')
  })
})

describe('useItemForm — isDirty', () => {
  it('is false initially in create mode', () => {
    const { isDirty } = useItemForm()
    expect(isDirty.value).toBe(false)
  })

  it('is false initially in edit mode', () => {
    const { isDirty } = useItemForm(baseItem)
    expect(isDirty.value).toBe(false)
  })

  it('keeps the original notes when only the name changes', () => {
    const form = useItemForm({
      ...baseItem,
      notes: ['East door', 'Upstairs'] as unknown as string,
    })
    expect(form.notes.value).toBe('East door\nUpstairs')
    expect(form.isDirty.value).toBe(false)
    form.name.value = 'Dinner'
    expect(form.toChanges()).toEqual({ name: 'Dinner' })
  })

  it('becomes true after a field changes', () => {
    const { name, isDirty } = useItemForm(baseItem)
    name.value = 'Changed name'
    expect(isDirty.value).toBe(true)
  })

  it('becomes false again after reset()', () => {
    const { name, isDirty, reset } = useItemForm(baseItem)
    name.value = 'Changed name'
    reset()
    expect(isDirty.value).toBe(false)
  })
})

describe('useItemForm — validation', () => {
  it('is invalid when name is empty', () => {
    const { isValid } = useItemForm()
    // dayId and name both empty in create mode → invalid
    expect(isValid.value).toBe(false)
  })

  it('has error for empty name', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    expect(form.errors.value['name']).toBeDefined()
    expect(form.isValid.value).toBe(false)
  })

  it('has error for empty dayId', () => {
    const form = useItemForm()
    form.name.value = 'Some activity'
    expect(form.errors.value['dayId']).toBeDefined()
    expect(form.isValid.value).toBe(false)
  })

  it('is valid when name and dayId are set', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Some activity'
    expect(form.isValid.value).toBe(true)
  })

  it('adds timeEnd error when end is before start', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Activity'
    form.timeStart.value = '14:00'
    form.timeEnd.value = '13:00'
    expect(form.errors.value['timeEnd']).toBeDefined()
    expect(form.isValid.value).toBe(false)
  })

  it('adds timeEnd error when end equals start', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Activity'
    form.timeStart.value = '14:00'
    form.timeEnd.value = '14:00'
    expect(form.errors.value['timeEnd']).toBeDefined()
  })

  it('adds costAmount error when amount is negative', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Activity'
    form.costAmount.value = -10
    expect(form.errors.value['costAmount']).toBeDefined()
    expect(form.isValid.value).toBe(false)
  })

  it('is valid when costAmount is zero', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Activity'
    form.costAmount.value = 0
    expect(form.errors.value['costAmount']).toBeUndefined()
    expect(form.isValid.value).toBe(true)
  })
})

describe('useItemForm — canSave', () => {
  it('is false in clean create mode (not dirty, not valid)', () => {
    const { canSave } = useItemForm()
    expect(canSave.value).toBe(false)
  })

  it('is false when dirty but invalid', () => {
    const form = useItemForm()
    form.category.value = 'sightseeing' // dirty but name/dayId still empty
    expect(form.isDirty.value).toBe(true)
    expect(form.isValid.value).toBe(false)
    expect(form.canSave.value).toBe(false)
  })

  it('is false when valid but not dirty', () => {
    const form = useItemForm(baseItem)
    expect(form.isDirty.value).toBe(false)
    expect(form.isValid.value).toBe(true)
    expect(form.canSave.value).toBe(false)
  })

  it('is true when dirty and valid', () => {
    const form = useItemForm(baseItem)
    form.name.value = 'Updated name'
    expect(form.isDirty.value).toBe(true)
    expect(form.isValid.value).toBe(true)
    expect(form.canSave.value).toBe(true)
  })
})

describe('useItemForm — toPayload', () => {
  it('returns required fields in correct shape', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Coffee break'
    const payload = form.toPayload()
    expect(payload.day_id).toBe('day-1')
    expect(payload.name).toBe('Coffee break')
    expect(payload.type).toBe('activity')
    expect(payload.booked).toBe(false)
  })

  it('builds Location object from locationName', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Coffee'
    form.locationName.value = 'Café Central'
    const payload = form.toPayload()
    expect(payload.location).toEqual({ name: 'Café Central' })
  })

  it('omits location when locationName is empty', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Coffee'
    const payload = form.toPayload()
    expect(payload.location).toBeUndefined()
  })

  it('builds Cost object from costAmount and costCurrency', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Lunch'
    form.costAmount.value = 25
    form.costCurrency.value = 'USD'
    const payload = form.toPayload()
    expect(payload.cost).toEqual({ amount: 2500, currency: 'USD' })
  })

  it('omits cost when costAmount is null', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Walk'
    const payload = form.toPayload()
    expect(payload.cost).toBeUndefined()
  })

  it('omits cost when costCurrency is empty', () => {
    const form = useItemForm()
    form.dayId.value = 'day-1'
    form.name.value = 'Walk'
    form.costAmount.value = 10
    // currency left empty
    const payload = form.toPayload()
    expect(payload.cost).toBeUndefined()
  })

  it('does not include id or sort_order in payload', () => {
    const payload = useItemForm(baseItem).toPayload()
    expect(
      (payload as unknown as Record<string, unknown>)['id'],
    ).toBeUndefined()
    expect(
      (payload as unknown as Record<string, unknown>)['sort_order'],
    ).toBeUndefined()
  })
})

describe('useItemForm — auto-duration', () => {
  it('calculates duration when both times are set', () => {
    const form = useItemForm()
    form.timeStart.value = '09:00'
    form.timeEnd.value = '11:30'
    expect(form.duration.value).toBe(150)
  })

  it('does not set duration when end is before start', () => {
    const form = useItemForm()
    form.timeStart.value = '14:00'
    form.timeEnd.value = '13:00'
    expect(form.duration.value).toBeNull()
  })

  it('does not override manually entered duration', () => {
    const form = useItemForm()
    form.duration.value = 90 // manual entry sets durationIsManual
    form.timeStart.value = '09:00'
    form.timeEnd.value = '11:30' // would be 150 if auto-calc ran
    expect(form.duration.value).toBe(90)
  })

  it('auto-calculates from times in edit mode when duration not changed', () => {
    // Item has duration=120 (pre-loaded), but durationIsManual starts false
    // Changing times should NOT recalc since item had a duration
    // Actually, the watch fires on initial set? No — watch only fires on changes.
    // In edit mode, changing timeEnd recalculates if durationIsManual=false.
    const form = useItemForm(baseItem) // duration=120, durationIsManual=false
    // Now change times — since duration was never manually set, auto-calc applies
    form.timeStart.value = '10:00'
    form.timeEnd.value = '12:00'
    expect(form.duration.value).toBe(120) // 12:00 - 10:00 = 120 min
  })
})

describe('useItemForm — reset', () => {
  it('restores all fields to initial values', () => {
    const form = useItemForm(baseItem)
    form.name.value = 'Changed'
    form.category.value = 'other'
    form.costAmount.value = 999
    form.booked.value = false
    form.reset()
    expect(form.name.value).toBe('Dinner at Trattoria')
    expect(form.category.value).toBe('dining')
    expect(form.costAmount.value).toBe('45.50')
    expect(form.booked.value).toBe(true)
  })

  it('restores duration and clears manual flag so auto-calc resumes', () => {
    const form = useItemForm()
    form.duration.value = 30 // sets durationIsManual
    form.reset()
    // After reset, durationIsManual is cleared
    form.timeStart.value = '08:00'
    form.timeEnd.value = '09:00'
    expect(form.duration.value).toBe(60) // auto-calc works again
  })

  it('makes isDirty false after reset', () => {
    const form = useItemForm(baseItem)
    form.name.value = 'Different'
    form.reset()
    expect(form.isDirty.value).toBe(false)
  })
})

describe('useItemForm — cost in minor units', () => {
  const edit = (cost: PersistedItem['cost']) =>
    useItemForm({ ...baseItem, cost })

  it.each([
    [20, 'EUR', { amount: 2000, currency: 'EUR' }],
    [20.15, 'eur ', { amount: 2015, currency: 'EUR' }],
    [2000, 'JPY', { amount: 2000, currency: 'JPY' }],
    [1.234, 'BHD', { amount: 1234, currency: 'BHD' }],
    [50_000, 'IDR', { amount: 5_000_000, currency: 'IDR' }],
  ])('saves a typed %d %s', (typed, currency, saved) => {
    const form = edit(undefined)
    form.costAmount.value = typed
    form.costCurrency.value = currency

    expect(form.errors.value['costAmount']).toBeUndefined()
    expect(form.toPayload().cost).toEqual(saved)
  })

  it.each([
    [20.155, 'EUR', 'Write at most 2 decimals for EUR.'],
    [20.5, 'jpy', 'JPY has no decimals. Write a whole number.'],
  ])('refuses %d %s and says why', (typed, currency, advice) => {
    const form = edit(undefined)
    form.costAmount.value = typed
    form.costCurrency.value = currency

    expect(form.errors.value['costAmount']).toBe(advice)
    expect(form.canSave.value).toBe(false)
  })

  it.each([
    { amount: 20, currency: 'EUR' },
    { amount: 12.5, currency: 'EUR' },
    { amount: 500, currency: 'jpy' },
  ])('does not change a saved cost of $amount $currency', (cost) => {
    const form = edit(cost)
    form.name.value = 'Another name'

    expect(form.toChanges()).toEqual({ name: 'Another name' })
  })

  it('has no change when a person types the same amount', () => {
    const form = edit({ amount: 2000, currency: 'EUR' })
    form.costAmount.value = 20

    expect(form.isDirty.value).toBe(false)
  })

  it('removes the cost when a person empties the field', () => {
    const form = edit({ amount: 2000, currency: 'EUR' })
    // An empty number field gives "".
    form.costAmount.value = ''

    expect(form.canSave.value).toBe(true)
    expect(form.toChanges()).toEqual({ cost: undefined })
  })
})

describe('the currency of the trip in the stop form', () => {
  it('stands in a new stop, and is no change by itself', () => {
    const { costCurrency, isDirty, toPayload, name } = useItemForm(
      undefined,
      'day-1',
      'JPY',
    )
    expect(costCurrency.value).toBe('JPY')
    expect(isDirty.value).toBe(false)
    name.value = 'Lunch'
    expect(toPayload().cost).toBeUndefined()
  })

  it('goes with a price that the person types', () => {
    const { costAmount, toPayload } = useItemForm(undefined, 'day-1', 'JPY')
    costAmount.value = '1200'
    expect(toPayload().cost).toEqual({ amount: 1200, currency: 'JPY' })
  })

  it('keeps a price when the person empties the currency', () => {
    const added = useItemForm(undefined, 'day-1', 'JPY')
    added.costAmount.value = '1200'
    added.costCurrency.value = ' '
    expect(added.toPayload().cost).toEqual({ amount: 1200, currency: 'JPY' })

    const item = { ...baseItem, cost: { amount: 2000, currency: 'EUR' } }
    const edited = useItemForm(item, undefined, 'JPY')
    edited.costCurrency.value = ''
    expect(edited.toChanges().cost).toEqual({ amount: 20, currency: 'JPY' })
  })

  it('checks the decimals of the currency that the price gets', () => {
    const form = useItemForm(baseItem, undefined, 'JPY')
    form.costAmount.value = '20.50'
    form.costCurrency.value = ''
    expect(form.errors.value['costAmount']).toContain('JPY has no decimals')
    expect(form.canSave.value).toBe(false)
  })

  it('asks for a currency when nobody knows one', () => {
    const form = useItemForm(baseItem)
    form.costCurrency.value = ''
    expect(form.errors.value['costAmount']).toContain('Write the currency')
    expect(form.canSave.value).toBe(false)
  })

  it('never replaces the currency of a saved price', () => {
    const item = { ...baseItem, cost: { amount: 2000, currency: 'EUR' } }
    expect(useItemForm(item, undefined, 'JPY').costCurrency.value).toBe('EUR')
  })
})
