import { describe, it, expect } from 'vitest'
import {
  MAX_EXTRA_FIELDS_BYTES,
  serializeExtraFields,
  deserializeExtraFields,
} from '@/shared/db/extraFields'
import { ExtraFieldsError } from '@/shared/db/errors'

describe('serializeExtraFields', () => {
  const knownKeys = new Set(['id', 'name', 'status'])

  it('returns null when all keys are known', () => {
    const entity = { id: '1', name: 'Test', status: 'active' }
    expect(serializeExtraFields(entity, knownKeys, 'trip')).toBeNull()
  })

  it('returns null when extra fields would be an empty object', () => {
    const entity = { id: '1', name: 'Test' }
    expect(serializeExtraFields(entity, knownKeys, 'trip')).toBeNull()
  })

  it('returns JSON string for unknown fields', () => {
    const entity = { id: '1', name: 'Test', custom_field: 'value', rating: 5 }
    const result = serializeExtraFields(entity, knownKeys, 'trip')
    expect(result).not.toBeNull()
    const parsed = JSON.parse(result!)
    expect(parsed).toEqual({ custom_field: 'value', rating: 5 })
  })

  it('handles nested objects in extra fields', () => {
    const entity = {
      id: '1',
      name: 'Test',
      metadata: { source: 'import', version: 2 },
    }
    const result = serializeExtraFields(entity, knownKeys, 'trip')
    const parsed = JSON.parse(result!)
    expect(parsed.metadata).toEqual({ source: 'import', version: 2 })
  })

  it('throws ExtraFieldsError when serialized JSON exceeds the limit', () => {
    const largeValue = 'x'.repeat(MAX_EXTRA_FIELDS_BYTES)
    const entity = { id: '1', name: 'Test', huge_field: largeValue }
    expect(() => serializeExtraFields(entity, knownKeys, 'trip')).toThrow(
      ExtraFieldsError,
    )
  })

  it('includes entity type in ExtraFieldsError', () => {
    const largeValue = 'x'.repeat(MAX_EXTRA_FIELDS_BYTES)
    const entity = { id: '1', name: 'Test', huge_field: largeValue }
    expect(() =>
      serializeExtraFields(entity, knownKeys, 'destination'),
    ).toThrow(/destination/)
  })

  it('allows exactly the limit', () => {
    // Build an entity whose extra_fields JSON is exactly at the limit
    const overhead = '{"k":""}'.length
    const value = 'a'.repeat(MAX_EXTRA_FIELDS_BYTES - overhead)
    const entity = { id: '1', name: 'Test', k: value }
    // Should not throw — at or under limit
    expect(() => serializeExtraFields(entity, knownKeys, 'trip')).not.toThrow()
  })
})

describe('deserializeExtraFields', () => {
  it('returns undefined when raw is null', () => {
    expect(deserializeExtraFields(null)).toBeUndefined()
  })

  it('returns undefined when raw is undefined', () => {
    expect(
      deserializeExtraFields(undefined as unknown as string | null),
    ).toBeUndefined()
  })

  it('parses valid JSON into an object', () => {
    const raw = '{"custom_field":"value","rating":5}'
    const result = deserializeExtraFields(raw)
    expect(result).toEqual({ custom_field: 'value', rating: 5 })
  })

  it('preserves key names exactly', () => {
    const raw = '{"CamelCase":"yes","snake_case":"also"}'
    const result = deserializeExtraFields(raw)
    expect(result).toHaveProperty('CamelCase', 'yes')
    expect(result).toHaveProperty('snake_case', 'also')
  })

  it('returns undefined for malformed JSON instead of throwing', () => {
    expect(deserializeExtraFields('{not valid json')).toBeUndefined()
    expect(deserializeExtraFields('just a string')).toBeUndefined()
    expect(deserializeExtraFields('')).toBeUndefined()
  })
})
