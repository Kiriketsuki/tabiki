import { describe, it, expect, expectTypeOf } from 'vitest'
import type {
  ImportPhase,
  ImportResult,
  DayResolution,
  MappedEntities,
} from '@/domains/trip-data/types/import-types'

describe('import-types', () => {
  describe('ImportPhase', () => {
    it('accepts all valid phase strings', () => {
      const phases: ImportPhase[] = [
        'idle',
        'validating',
        'previewing',
        'conflict',
        'applying',
        'done',
        'error',
      ]

      // Runtime guard — the real value is the compile-time exhaustiveness check above
      expect(phases.every((p) => typeof p === 'string')).toBe(true)
    })
  })

  describe('ImportResult discriminated union', () => {
    it('narrows to success branch on status === "success"', () => {
      const result: ImportResult = {
        status: 'success',
        trip: {
          id: 'trip-1',
          slug: 'trip-1',
          format_version: '1.0',
          name: 'Test Trip',
          start_date: '2026-04-01',
          end_date: '2026-04-10',
          home_currency: 'SGD',
          status: 'planning',
          body: '',
          created_at: '2026-03-26T00:00:00.000Z',
          updated_at: '2026-03-26T00:00:00.000Z',
        },
        warnings: [],
      }

      if (result.status === 'success') {
        expectTypeOf(result.trip).toHaveProperty('slug')
        expect(result.trip.slug).toBe('trip-1')
      }
    })

    it('narrows to conflict branch on status === "conflict"', () => {
      const result: ImportResult = {
        status: 'conflict',
        existing: {
          trip: {
            id: 'trip-1',
            slug: 'trip-1',
            format_version: '1.0',
            name: 'Existing',
            start_date: '2026-04-01',
            end_date: '2026-04-10',
            home_currency: 'SGD',
            status: 'planning',
            body: '',
            created_at: '2026-03-26T00:00:00.000Z',
            updated_at: '2026-03-26T00:00:00.000Z',
          },
          destinations: [],
          days: [],
          items: [],
          tags: [],
        },
        incoming: {
          trip: {
            type: 'trip',
            format_version: '1.0',
            name: 'Incoming',
            slug: 'trip-1',
            start_date: '2026-04-01',
            end_date: '2026-04-10',
            home_currency: 'SGD',
            destinations: [],
            body: '',
          },
          days: [],
        },
        warnings: [],
      }

      if (result.status === 'conflict') {
        expectTypeOf(result.existing).toHaveProperty('trip')
        expectTypeOf(result.incoming).toHaveProperty('days')
        expect(result.existing.tags).toEqual([])
      }
    })

    it('narrows to error branch on status === "error"', () => {
      const result: ImportResult = {
        status: 'error',
        errors: [
          {
            code: 'MISSING_TYPE',
            severity: 'error',
            field: 'trip.name',
            message: 'Name is required',
          },
        ],
        warnings: [],
      }

      if (result.status === 'error') {
        // Compile-time: result.errors is narrowed to readonly ValidationIssue[]
        expectTypeOf(result.errors).toMatchTypeOf<
          readonly {
            code: string
            message: string
            severity: 'error' | 'warning'
          }[]
        >()
        expect(result.errors).toHaveLength(1)
      }
    })
  })

  describe('DayResolution', () => {
    it('accepts "keep-existing" literal', () => {
      const r: DayResolution = 'keep-existing'
      expect(r).toBe('keep-existing')
    })

    it('accepts "take-incoming" literal', () => {
      const r: DayResolution = 'take-incoming'
      expect(r).toBe('take-incoming')
    })

    it('accepts cherryPick object form', () => {
      const r: DayResolution = { cherryPick: ['item-1', 'item-2'] }
      expect(r).toEqual({ cherryPick: ['item-1', 'item-2'] })
    })
  })

  describe('MappedEntities', () => {
    it('has all required fields', () => {
      expectTypeOf<MappedEntities>().toHaveProperty('trip')
      expectTypeOf<MappedEntities>().toHaveProperty('destinations')
      expectTypeOf<MappedEntities>().toHaveProperty('days')
      expectTypeOf<MappedEntities>().toHaveProperty('items')
      expectTypeOf<MappedEntities>().toHaveProperty('tags')
    })
  })
})
