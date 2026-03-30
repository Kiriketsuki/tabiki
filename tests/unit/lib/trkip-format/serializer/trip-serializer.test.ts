// tests/unit/lib/trkip-format/serializer/trip-serializer.test.ts
import { describe, it, expect } from 'vitest'
import { serializeTrip } from '@/lib/trkip-format/serializer/trip-serializer'
import type { Trip } from '@/lib/trkip-format/types'

const trip: Trip = {
  type: 'trip',
  format_version: '1.0',
  name: 'Tokyo Trip',
  slug: 'tokyo-trip',
  start_date: '2026-04-10',
  end_date: '2026-04-12',
  home_currency: 'SGD',
  status: 'planning',
  destinations: [
    { name: 'Tokyo', lat: 35.6762, lng: 139.6503, country: 'Japan' },
  ],
  body: '\nPacking notes.',
}

describe('serializeTrip', () => {
  it('produces valid frontmatter + body', () => {
    const output = serializeTrip(trip)
    expect(output).toMatch(/^---\n/)
    expect(output).toContain('type: trip')
    expect(output).toContain('name: Tokyo Trip')
    expect(output).toContain('Packing notes.')
  })

  it('includes destinations as YAML list', () => {
    const output = serializeTrip(trip)
    expect(output).toContain('- name: Tokyo')
    expect(output).toContain('lat: 35.6762')
  })

  it('omits body section when body is empty', () => {
    const noBody = { ...trip, body: '' }
    const output = serializeTrip(noBody)
    expect(output).toMatch(/---\n$/)
  })

  it('preserves unknown fields in output', () => {
    const extended = { ...trip, custom_field: 'hello' }
    const output = serializeTrip(extended)
    expect(output).toContain('custom_field: hello')
  })
})
