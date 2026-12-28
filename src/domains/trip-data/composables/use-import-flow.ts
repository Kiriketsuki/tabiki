import { computed, hasInjectionContext, inject, ref } from 'vue'
import type { TripFolder, ValidationResult } from '@/lib/trkip-format'
import type { ImportFileError } from '@/domains/trip-data/types/import-types'
import { parseFolder } from '@/lib/trkip-format'
import {
  explainSavedPair,
  explainTripFiles,
} from '@/domains/trip-data/services/trip-file-words'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import { EXISTS_BY_SLUG_KEY } from '@/domains/trip-data/injection-keys'
import { logger } from '@/shared/logger'

/**
 * Joins the check of the files with the check of the import. The preview is the
 * last screen before the import, so it shows what stops the import and what the
 * import leaves out. Both checks can find the same problem, and then the check of
 * the import wins.
 */
function checkImport(
  folder: TripFolder,
  files: ValidationResult,
  isNewTrip: boolean,
): ValidationResult {
  const { errors, warnings } = validateForImport(folder, { isNewTrip })
  const stops = new Set(errors.map((error) => error.code))
  const fileWarnings = files.warnings.filter(({ code }) => !stops.has(code))
  const known = new Set(fileWarnings.map((warning) => warning.code))
  return {
    ...files,
    errors: [...files.errors, ...errors],
    warnings: [
      ...(isNewTrip ? fileWarnings : fileWarnings.map(explainSavedPair)),
      ...warnings.filter((warning) => !known.has(warning.code)),
    ],
  }
}

export function useImportFlow() {
  const existsBySlug = hasInjectionContext()
    ? inject(EXISTS_BY_SLUG_KEY, null)
    : null

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const step = ref<1 | 2 | 3>(1)
  const inputData = ref<Map<string, string> | null>(null)
  const parsedFolder = ref<TripFolder | null>(null)
  const validationResult = ref<ValidationResult | null>(null)
  const parseErrors = ref<ImportFileError[]>([])
  const stepCount = ref<2 | 3>(2)

  /** The number of the last added files. A slow answer for older ones is late. */
  let lastCheck = 0

  // ---------------------------------------------------------------------------
  // Computed
  // ---------------------------------------------------------------------------

  const canAdvance = computed<boolean>(() => {
    if (step.value === 1) return parsedFolder.value !== null
    if (step.value === 2) {
      // The import refuses a trip with an error, so nobody can start it.
      return (
        parsedFolder.value !== null &&
        validationResult.value?.errors.length === 0
      )
    }
    return false
  })

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  function setInputData(data: Map<string, string>): void {
    inputData.value = data
    processInput()
  }

  function processInput(): void {
    if (inputData.value === null) return
    const check = (lastCheck += 1)

    const parsed = parseFolder(inputData.value)
    const result = {
      data: parsed.data,
      validation: explainTripFiles(parsed.validation),
    }
    validationResult.value = result.validation

    if (result.data === null) {
      parsedFolder.value = null
      const { errors } = result.validation
      // A broken trip file also reports "no trip file". That second message
      // misleads, so a named file wins.
      const named = errors.filter((e) => e.file !== undefined)
      parseErrors.value = (named.length > 0 ? named : errors).map((e) => ({
        file: e.file ?? e.field ?? 'unknown',
        line: e.line,
        error: e.message,
      }))
      return
    }

    validationResult.value = checkImport(result.data, result.validation, true)
    const limit = validationResult.value.errors.find(
      (error) => error.code === 'TRIP_TOO_LONG',
    )
    if (limit) {
      parsedFolder.value = null
      parseErrors.value = [{ limit: true, error: limit.message }]
      return
    }
    void checkSavedTrip(result.data, result.validation, check)

    parsedFolder.value = result.data
    parseErrors.value = []
    step.value = 2
  }

  /** The rules are stricter for a trip that is already on this device. */
  async function checkSavedTrip(
    folder: TripFolder,
    files: ValidationResult,
    check: number,
  ): Promise<void> {
    try {
      if (!(await existsBySlug?.(folder.trip.slug))) return
    } catch (reason) {
      // The import checks this again and then says what is wrong.
      logger.error('[import] the check for a saved trip failed', reason)
      return
    }
    if (check !== lastCheck) return
    validationResult.value = checkImport(folder, files, false)
  }

  function clearErrors(): void {
    parseErrors.value = []
  }

  function reset(): void {
    step.value = 1
    inputData.value = null
    parsedFolder.value = null
    validationResult.value = null
    parseErrors.value = []
    stepCount.value = 2
  }

  // ---------------------------------------------------------------------------
  // Public surface
  // ---------------------------------------------------------------------------

  return {
    step,
    inputData,
    parsedFolder,
    validationResult,
    parseErrors,
    stepCount,
    canAdvance,
    setInputData,
    processInput,
    clearErrors,
    reset,
  }
}
