// tests/unit/lib/trkip-format/serializer/day-serializer.test.ts
import { describe, it, expect } from 'vitest'
import { serializeDay } from '@/lib/trkip-format/serializer/day-serializer'
import type { Day } from '@/lib/trkip-format/types'

const day: Day = {
  type: 'day',
  format_version: '1.0',
  trip: 'tokyo-trip',
  date: '2026-04-11',
  day_number: 2,
  title: 'Shibuya Day',
  cities: ['Tokyo'],
  items: [
    {
      id: 'shrine-a7k2',
      type: 'activity',
      name: 'Meiji Shrine',
      time_start: '09:00',
      cost: { amount: 0, currency: 'JPY' },
    },
  ],
  body: '\nNotes about the day.',
}

describe('serializeDay', () => {
  it('produces valid frontmatter + body', () => {
    const output = serializeDay(day)
    expect(output).toMatch(/^---\n/)
    expect(output).toContain('type: day')
    expect(output).toContain('day_number: 2')
    expect(output).toContain('Notes about the day.')
  })

  it('includes items as YAML list', () => {
    const output = serializeDay(day)
    expect(output).toContain('- id: shrine-a7k2')
    expect(output).toContain('name: Meiji Shrine')
  })

  it('omits body when empty', () => {
    const noBody = { ...day, body: '' }
    const output = serializeDay(noBody)
    expect(output).toMatch(/---\n$/)
  })
})
