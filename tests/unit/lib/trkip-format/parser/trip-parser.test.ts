// tests/unit/lib/trkip-format/parser/trip-parser.test.ts
import { describe, it, expect } from 'vitest'
import { parseTrip } from '@/lib/trkip-format/parser/trip-parser'

const VALID_TRIP = `---
type: trip
format_version: "1.0"
name: "Tokyo & Kyoto Spring 2026"
slug: tokyo-kyoto-spring-2026
start_date: 2026-04-10
end_date: 2026-04-17
home_currency: SGD
status: planning
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
    country: Japan
---

Packing notes here.`

const TRIP_WITH_BOOKINGS = `---
type: trip
format_version: "1.0"
name: "Tokyo & Kyoto Spring 2026"
slug: tokyo-kyoto-spring-2026
start_date: 2026-04-10
end_date: 2026-04-17
home_currency: SGD
status: planning
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
    country: Japan
bookings:
  - id: ana-nh203
    type: flight
    status: confirmed
    name: ANA NH203
    confirmation_code: ABC123
    provider: ANA
    date_start: 2026-04-10
    date_end: 2026-04-10
    details:
      airline: ANA
      flight_number: NH203
      departure_time: "10:30"
      arrival_time: "14:00"
      cabin_class: economy
    item_ids:
      - visit-temple
    attachments:
      - id: ana-confirmation
        kind: document
        filename: ana-confirmation.pdf
        mime_type: application/pdf
        file_path: bookings/tokyo-kyoto-spring-2026/ana-nh203/ana-confirmation.pdf
        size_bytes: 1024
        created_at: "2026-04-10T00:00:00.000Z"
---

Packing notes here.`

describe('parseTrip', () => {
  it('parses a valid trip file', () => {
    const result = parseTrip(VALID_TRIP)
    expect(result.data).not.toBeNull()
    expect(result.data!.name).toBe('Tokyo & Kyoto Spring 2026')
    expect(result.data!.destinations).toHaveLength(1)
    expect(result.data!.destinations[0].lat).toBe(35.6762)
    expect(result.data!.body).toBe('Packing notes here.')
    expect(result.validation.errors).toHaveLength(0)
  })

  it('returns null data on missing required field', () => {
    const noName = VALID_TRIP.replace('name: "Tokyo & Kyoto Spring 2026"\n', '')
    const result = parseTrip(noName)
    expect(result.data).toBeNull()
    expect(result.validation.errors.length).toBeGreaterThan(0)
  })

  it('returns null data for wrong type', () => {
    const dayType = VALID_TRIP.replace('type: trip', 'type: day')
    const result = parseTrip(dayType)
    expect(result.data).toBeNull()
  })

  it('preserves unknown fields', () => {
    const withExtra = VALID_TRIP.replace(
      'status: planning',
      'status: planning\ncustom: hello',
    )
    const result = parseTrip(withExtra)
    expect(result.data).not.toBeNull()
    expect(result.data!.custom).toBe('hello')
    expect(result.validation.warnings.some((w) => w.field === 'custom')).toBe(
      true,
    )
  })

  it('parses bookings without treating them as unknown fields', () => {
    const result = parseTrip(TRIP_WITH_BOOKINGS)
    expect(result.data).not.toBeNull()
    expect(result.data!.bookings).toHaveLength(1)
    expect(result.data!.bookings?.[0].item_ids).toEqual(['visit-temple'])
    expect(
      result.validation.warnings.some((w) => w.field === 'bookings'),
    ).toBe(false)
  })

  it('warns on unknown format_version but still parses', () => {
    const v2 = VALID_TRIP.replace(
      'format_version: "1.0"',
      'format_version: "2.0"',
    )
    const result = parseTrip(v2)
    expect(result.data).not.toBeNull()
    expect(
      result.validation.warnings.some((w) => w.field === 'format_version'),
    ).toBe(true)
  })
})
