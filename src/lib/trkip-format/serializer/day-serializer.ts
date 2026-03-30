// src/lib/trkip-format/serializer/day-serializer.ts
import { stringify } from 'yaml'
import type { Day } from '../types/day'

export function serializeDay(day: Day): string {
  const { body, ...frontmatterData } = day
  const yamlStr = stringify(frontmatterData, { lineWidth: 0 })
  const result = `---\n${yamlStr}---`

  if (body) {
    return result + '\n' + body
  }
  return result + '\n'
}
