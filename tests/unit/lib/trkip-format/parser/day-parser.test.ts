// tests/unit/lib/trkip-format/parser/day-parser.test.ts
import { describe, it, expect } from 'vitest'
import { parseDay } from '@/lib/trkip-format/parser/day-parser'

const VALID_DAY = `---
type: day
format_version: "1.0"
trip: tokyo-kyoto-spring-2026
date: 2026-04-11
day_number: 2
title: "Shibuya & Harajuku"
cities:
  - Tokyo
items:
  - id: meiji-shrine-a7k2
    type: activity
    name: Meiji Shrine
    time_start: "09:00"
    time_end: "10:30"
    duration: 90
    location:
      name: Meiji Jingu
      lat: 35.6764
      lng: 139.6993
    cost:
      amount: 0
      currency: JPY
    category: temple
    booked: false
---

Visit early morning.`

describe('parseDay', () => {
  it('parses a valid day file', () => {
    const result = parseDay(VALID_DAY)
    expect(result.data).not.toBeNull()
    expect(result.data!.day_number).toBe(2)
    expect(result.data!.items).toHaveLength(1)
    expect(result.data!.items[0].id).toBe('meiji-shrine-a7k2')
    expect(result.data!.items[0].cost!.amount).toBe(0)
    expect(result.data!.body).toBe('Visit early morning.')
    expect(result.validation.errors).toHaveLength(0)
  })

  it('returns null data on missing items', () => {
    const noItems = VALID_DAY.replace(/items:[\s\S]*?(?=---)/, '')
    const result = parseDay(noItems)
    expect(result.data).toBeNull()
  })

  it('returns null data for wrong type', () => {
    const tripType = VALID_DAY.replace('type: day', 'type: trip')
    const result = parseDay(tripType)
    expect(result.data).toBeNull()
  })

  it('returns error for invalid item type', () => {
    const bad = VALID_DAY.replace('type: activity', 'type: sightseeing')
    const result = parseDay(bad)
    expect(result.data).toBeNull()
    expect(
      result.validation.errors.some((e) => e.field?.includes('type')),
    ).toBe(true)
  })

  it('preserves optional fields on items', () => {
    const result = parseDay(VALID_DAY)
    const item = result.data!.items[0]
    expect(item.location?.name).toBe('Meiji Jingu')
    expect(item.duration).toBe(90)
    expect(item.booked).toBe(false)
  })
})
