import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { TripFolder, ValidationResult } from '@/lib/trkip-format'

// ---------------------------------------------------------------------------
// Mock @/lib/trkip-format — parseFolder
// ---------------------------------------------------------------------------

const mockParseFolder = vi.fn()

vi.mock('@/lib/trkip-format', () => ({
  parseFolder: (...args: unknown[]) => mockParseFolder(...args),
}))

// ---------------------------------------------------------------------------
// Import under test (after mock)
// ---------------------------------------------------------------------------

import { useImportFlow } from '@/domains/trip-data/composables/use-import-flow'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const VALID_FOLDER: TripFolder = {
  trip: {
    type: 'trip',
    format_version: '1.0',
    name: 'Tokyo Trip',
    slug: 'tokyo-trip',
    start_date: '2026-04-01',
    end_date: '2026-04-10',
    home_currency: 'SGD',
    destinations: [],
    body: '',
  },
  days: [],
}

const SUCCESS_RESULT = {
  data: VALID_FOLDER,
  validation: { errors: [], warnings: [] } satisfies ValidationResult,
}

const FAILURE_RESULT = {
  data: null,
  validation: {
    errors: [
      {
        code: 'PARSE_ERROR',
        severity: 'error' as const,
        field: 'trip.trkip',
        message: 'Invalid frontmatter',
      },
    ],
    warnings: [],
  } satisfies ValidationResult,
}

const NON_PARSE_ERROR_RESULT = {
  data: null,
  validation: {
    errors: [
      {
        code: 'MISSING_TYPE',
        severity: 'error' as const,
        field: 'trip.type',
        message: 'Type is required',
      },
    ],
    warnings: [],
  } satisfies ValidationResult,
}

const SAMPLE_INPUT = new Map([['trip.trkip', '---\ntype: trip\n---']])

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useImportFlow', () => {
  beforeEach(() => {
    mockParseFolder.mockReset()
  })

  // -------------------------------------------------------------------------
  // Initial state
  // -------------------------------------------------------------------------

  describe('initial state', () => {
    it('step starts at 1', () => {
      const { step } = useImportFlow()
      expect(step.value).toBe(1)
    })

    it('inputData starts as null', () => {
      const { inputData } = useImportFlow()
      expect(inputData.value).toBeNull()
    })

    it('stepCount starts at 2', () => {
      const { stepCount } = useImportFlow()
      expect(stepCount.value).toBe(2)
    })

    it('parsedFolder starts as null', () => {
      const { parsedFolder } = useImportFlow()
      expect(parsedFolder.value).toBeNull()
    })

    it('parseErrors starts empty', () => {
      const { parseErrors } = useImportFlow()
      expect(parseErrors.value).toHaveLength(0)
    })
  })

  // -------------------------------------------------------------------------
  // setInputData + processInput — success
  // -------------------------------------------------------------------------

  describe('setInputData and processInput — success', () => {
    it('stores inputData', () => {
      mockParseFolder.mockReturnValue(SUCCESS_RESULT)
      const { inputData, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(inputData.value).toStrictEqual(SAMPLE_INPUT)
    })

    it('calls parseFolder with the input map', () => {
      mockParseFolder.mockReturnValue(SUCCESS_RESULT)
      const { setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(mockParseFolder).toHaveBeenCalledOnce()
      expect(mockParseFolder).toHaveBeenCalledWith(SAMPLE_INPUT)
    })

    it('sets parsedFolder when parse returns data', () => {
      mockParseFolder.mockReturnValue(SUCCESS_RESULT)
      const { parsedFolder, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(parsedFolder.value).toEqual(VALID_FOLDER)
    })

    it('advances step to 2 on successful parse', () => {
      mockParseFolder.mockReturnValue(SUCCESS_RESULT)
      const { step, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(step.value).toBe(2)
    })

    it('clears parseErrors on successful parse', () => {
      mockParseFolder.mockReturnValue(SUCCESS_RESULT)
      const { parseErrors, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(parseErrors.value).toHaveLength(0)
    })
  })

  // -------------------------------------------------------------------------
  // processInput — failure
  // -------------------------------------------------------------------------

  describe('processInput — failure', () => {
    it('sets parseErrors when parse returns null data', () => {
      mockParseFolder.mockReturnValue(FAILURE_RESULT)
      const { parseErrors, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(parseErrors.value).toHaveLength(1)
      expect(parseErrors.value[0]).toEqual({
        file: 'trip.trkip',
        error: 'Tabiki cannot read this file.',
      })
    })

    it('stays on step 1 when parse fails', () => {
      mockParseFolder.mockReturnValue(FAILURE_RESULT)
      const { step, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(step.value).toBe(1)
    })

    it('leaves parsedFolder as null when parse fails', () => {
      mockParseFolder.mockReturnValue(FAILURE_RESULT)
      const { parsedFolder, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(parsedFolder.value).toBeNull()
    })

    it('includes validation errors, so a failed import is never silent', () => {
      mockParseFolder.mockReturnValue(NON_PARSE_ERROR_RESULT)
      const { parseErrors, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      expect(parseErrors.value).toEqual([
        { file: 'trip.type', error: 'Type is required' },
      ])
    })
  })

  // -------------------------------------------------------------------------
  // canAdvance computed
  // -------------------------------------------------------------------------

  describe('canAdvance computed', () => {
    it('is false on step 1 with no inputData', () => {
      const { canAdvance } = useImportFlow()
      expect(canAdvance.value).toBe(false)
    })

    it('is false on step 1 when inputData is present but parse failed', () => {
      mockParseFolder.mockReturnValue(FAILURE_RESULT)
      const { canAdvance, setInputData } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      // inputData is set but parsedFolder is null — cannot advance
      expect(canAdvance.value).toBe(false)
    })

    it('is true on step 2 when parsedFolder is set', () => {
      mockParseFolder.mockReturnValue(SUCCESS_RESULT)
      const { canAdvance, setInputData } = useImportFlow()
      setInputData(SAMPLE_INPUT)

      // step is now 2 and parsedFolder is set
      expect(canAdvance.value).toBe(true)
    })

    it('is false on step 2 when parsedFolder is null', () => {
      mockParseFolder.mockReturnValue(FAILURE_RESULT)
      const { canAdvance, step, setInputData } = useImportFlow()
      setInputData(SAMPLE_INPUT)

      // Force step to 2 manually to test the step 2 branch
      step.value = 2

      expect(canAdvance.value).toBe(false)
    })
  })

  // -------------------------------------------------------------------------
  // reset
  // -------------------------------------------------------------------------

  describe('reset', () => {
    it('restores all state to initial values', () => {
      mockParseFolder.mockReturnValue(SUCCESS_RESULT)
      const {
        step,
        inputData,
        parsedFolder,
        parseErrors,
        stepCount,
        setInputData,
        reset,
      } = useImportFlow()

      setInputData(SAMPLE_INPUT)

      reset()

      expect(step.value).toBe(1)
      expect(inputData.value).toBeNull()
      expect(parsedFolder.value).toBeNull()
      expect(parseErrors.value).toHaveLength(0)
      expect(stepCount.value).toBe(2)
    })
  })
})

describe('useImportFlow — warnings of the import', () => {
  it('adds what the import leaves out to the preview', () => {
    const parserWarning = {
      code: 'DATE_OUT_OF_RANGE',
      severity: 'warning' as const,
      message: 'From the parser',
    }
    mockParseFolder.mockReturnValue({
      data: {
        ...VALID_FOLDER,
        trip: {
          ...VALID_FOLDER.trip,
          map: { pins: [{ id: 'no-place' }], tile_regions: [], poi_cache: {} },
        },
        days: [
          {
            type: 'day',
            format_version: '1.0',
            trip: 'tokyo-trip',
            date: '2027-01-01',
            day_number: 1,
            items: [],
            body: '',
          },
        ],
      },
      validation: { errors: [], warnings: [parserWarning] },
    })
    const flow = useImportFlow()
    flow.setInputData(SAMPLE_INPUT)

    // The parser and the import can report the same thing. One message is enough.
    expect(
      flow.validationResult.value?.warnings.map((warning) => warning.message),
    ).toEqual([
      'From the parser',
      'Tabiki left out 1 entry of the map that it cannot read.',
    ])
  })
})

describe('useImportFlow - errors that stop the import', () => {
  const folderWith = (trip: string, dates: string[]) => ({
    data: {
      ...VALID_FOLDER,
      days: dates.map((date, index) => ({
        type: 'day',
        format_version: '1.0',
        trip,
        date,
        day_number: index + 1,
        items: [],
        body: '',
      })),
    },
    validation: { errors: [], warnings: [] },
  })
  const errors = (flow: ReturnType<typeof useImportFlow>) =>
    flow.validationResult.value?.errors.map((error) => error.message)

  it('shows them and keeps the import off', () => {
    mockParseFolder.mockReturnValue(folderWith('other-trip', ['2026-04-01']))
    const flow = useImportFlow()

    flow.setInputData(SAMPLE_INPUT)

    expect(errors(flow)).toEqual([
      'The day 2026-04-01 belongs to another trip.',
    ])
    expect(flow.canAdvance.value).toBe(false)
  })

  it('refuses two days on one date when the trip is saved already', async () => {
    mockParseFolder.mockReturnValue(
      folderWith('tokyo-trip', ['2026-04-01', '2026-04-01']),
    )
    const flow = useImportFlow()
    flow.setInputData(SAMPLE_INPUT)
    expect(flow.canAdvance.value).toBe(true)

    await flow.checkAgainstSaved(() => Promise.resolve(true))

    expect(errors(flow)).toEqual(['Two days have the date 2026-04-01.'])
    expect(flow.validationResult.value?.warnings).toEqual([])
    expect(flow.canAdvance.value).toBe(false)
  })
})
