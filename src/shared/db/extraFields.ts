import { ExtraFieldsError } from './errors'

// The map of a trip and the details of a booking live here, so a normal trip can
// need more than a few kilobytes. The limit only stops a file that is not a trip.
export const MAX_EXTRA_FIELDS_BYTES = 1024 * 1024

// A trip file can have its own fields. Keep them apart from the fields that the
// app reads. Only the comparison and the JSON column need the complete record.
export const FILE_FIELDS = Symbol('extra_fields')

export function fieldsForJson(row: unknown): unknown {
  if (!row || typeof row !== 'object' || !(FILE_FIELDS in row)) return row
  const fields = Object.entries(row).map(([name, value]) => [
    name,
    fieldsForJson(value),
  ])
  return { ...(row[FILE_FIELDS] as object), ...Object.fromEntries(fields) }
}

export function serializeExtraFields(
  entity: Record<string, unknown>,
  knownKeys: ReadonlySet<string>,
  entityType: string,
): string | null {
  const fields = fieldsForJson(entity) as Record<string, unknown>
  const extra: Record<string, unknown> = Object.create(null)
  let hasExtra = false

  for (const key of Object.keys(fields)) {
    if (!knownKeys.has(key)) {
      extra[key] = fields[key]
      hasExtra = true
    }
  }

  if (!hasExtra) return null

  const json = JSON.stringify(extra)
  const byteLength = new TextEncoder().encode(json).byteLength

  if (byteLength > MAX_EXTRA_FIELDS_BYTES) {
    throw new ExtraFieldsError(entityType, byteLength, MAX_EXTRA_FIELDS_BYTES)
  }

  return json
}

export function deserializeExtraFields(
  raw: string | null,
): Record<string, unknown> | undefined {
  if (raw == null) return undefined
  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch {
    return undefined
  }
}
