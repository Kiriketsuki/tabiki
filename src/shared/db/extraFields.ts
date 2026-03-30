import { ExtraFieldsError } from './errors'

const MAX_EXTRA_FIELDS_BYTES = 4096

export function serializeExtraFields(
  entity: Record<string, unknown>,
  knownKeys: ReadonlySet<string>,
  entityType: string,
): string | null {
  const extra: Record<string, unknown> = {}
  let hasExtra = false

  for (const key of Object.keys(entity)) {
    if (!knownKeys.has(key)) {
      extra[key] = entity[key]
      hasExtra = true
    }
  }

  if (!hasExtra) return null

  const json = JSON.stringify(extra)
  const byteLength = new TextEncoder().encode(json).byteLength

  if (byteLength > MAX_EXTRA_FIELDS_BYTES) {
    throw new ExtraFieldsError(entityType, byteLength)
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
