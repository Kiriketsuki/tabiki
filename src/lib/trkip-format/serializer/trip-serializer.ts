// src/lib/trkip-format/serializer/trip-serializer.ts
import { stringify } from 'yaml'
import type { Trip } from '../types/trip'

export function serializeTrip(trip: Trip): string {
  const { body, ...frontmatterData } = trip
  const yamlStr = stringify(frontmatterData, { lineWidth: 0 })
  const result = `---\n${yamlStr}---`

  if (body) {
    return result + '\n' + body
  }
  return result + '\n'
}
