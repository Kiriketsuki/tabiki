import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import TravelYearWaveform from '@/domains/trip/components/TravelYearWaveform.vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'

function makeTrip(overrides: Partial<PersistedTrip> = {}): PersistedTrip {
  return {
    id: 'trip-1',
    slug: 'test-trip',
    format_version: '1',
    name: 'Test Trip',
    start_date: '2025-06-15',
    end_date: '2025-06-20',
    home_currency: 'USD',
    status: 'planning',
    body: '',
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

function mountWaveform(props: {
  trips: readonly PersistedTrip[]
  zoom?: 'all-time' | 'year'
}) {
  return mount(TravelYearWaveform, {
    props,
  })
}

describe('TravelYearWaveform', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('applyZoom("all-time") sets yearWindow to yearBounds min/max', async () => {
    const trips = [
      makeTrip({ id: 't1', start_date: '2023-03-01', end_date: '2023-03-10' }),
      makeTrip({ id: 't2', start_date: '2025-09-01', end_date: '2025-09-15' }),
    ]
    const wrapper = mountWaveform({ trips, zoom: 'year' })

    const allTimeBtn = wrapper
      .findAll('button.waveform__zoom')
      .find((b) => b.text() === 'All years')!
    await allTimeBtn.trigger('click')
    await nextTick()

    const emitted = wrapper.emitted('window-change')!
    const last = emitted[emitted.length - 1][0] as {
      startYear: number
      endYear: number
    }
    expect(last.startYear).toBe(2022)
    expect(last.endYear).toBe(2026)
  })

  it('applyZoom("year") sets yearWindow to thisYear/thisYear', async () => {
    const thisYear = new Date().getFullYear()
    const trips = [
      makeTrip({ id: 't1', start_date: '2020-01-01', end_date: '2020-12-31' }),
    ]
    const wrapper = mountWaveform({ trips, zoom: 'all-time' })

    const yearBtn = wrapper
      .findAll('button.waveform__zoom')
      .find((b) => b.text() === 'This year')!
    await yearBtn.trigger('click')
    await nextTick()

    const emitted = wrapper.emitted('window-change')!
    const last = emitted[emitted.length - 1][0] as {
      startYear: number
      endYear: number
    }
    expect(last.startYear).toBe(thisYear)
    expect(last.endYear).toBe(thisYear)
  })

  it('wavePath returns empty string when trips prop is empty', () => {
    const wrapper = mountWaveform({ trips: [] })
    const path = wrapper.find('.waveform__svg path')
    expect(path.attributes('d')).toBe('')
  })

  it('wavePath returns non-empty SVG path when trips span multiple months', async () => {
    const thisYear = new Date().getFullYear()
    const trips = [
      makeTrip({
        id: 't1',
        start_date: `${thisYear}-01-15`,
        end_date: `${thisYear}-04-20`,
      }),
      makeTrip({
        id: 't2',
        start_date: `${thisYear}-06-01`,
        end_date: `${thisYear}-08-30`,
      }),
    ]
    const wrapper = mountWaveform({ trips, zoom: 'all-time' })
    const allTimeBtn = wrapper
      .findAll('.waveform__zoom')
      .find((b) => b.text() === 'All years')
    await allTimeBtn!.trigger('click')
    await nextTick()
    const path = wrapper.find('.waveform__svg path')
    const d = path.attributes('d') ?? ''
    expect(d).toContain('M')
    expect(d).toContain('L')
    expect(d.length).toBeGreaterThan(10)
  })

  it('yearLabels contains expected year values within the window', async () => {
    const trips = [
      makeTrip({ id: 't1', start_date: '2023-06-01', end_date: '2025-06-01' }),
    ]
    const wrapper = mountWaveform({ trips, zoom: 'all-time' })

    const allTimeBtn = wrapper
      .findAll('button.waveform__zoom')
      .find((b) => b.text() === 'All years')!
    await allTimeBtn.trigger('click')
    await nextTick()

    const labels = wrapper.findAll('.waveform__label')
    const years = labels.map((l) => Number(l.text()))
    expect(years).toContain(2023)
    expect(years).toContain(2024)
    expect(years).toContain(2025)
  })
})
