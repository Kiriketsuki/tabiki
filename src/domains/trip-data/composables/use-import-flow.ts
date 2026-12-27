import { ref, computed } from 'vue'
import type { TripFolder, ValidationResult } from '@/lib/trkip-format'
import type { ImportFileError } from '@/domains/trip-data/types/import-types'
import { parseFolder } from '@/lib/trkip-format'
import { explainTripFiles } from '@/domains/trip-data/services/trip-file-words'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import { logger } from '@/shared/logger'

export function useImportFlow() {
  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const step = ref<1 | 2 | 3>(1)
  const inputData = ref<Map<string, string> | null>(null)
  const parsedFolder = ref<TripFolder | null>(null)
  const validationResult = ref<ValidationResult | null>(null)
  const parseErrors = ref<ImportFileError[]>([])
  const stepCount = ref<2 | 3>(2)
  // The import refuses this trip, so the button stays off.
  const blocked = ref(false)
  let parserReport: ValidationResult = { errors: [], warnings: [] }

  // ---------------------------------------------------------------------------
  // Computed
  // ---------------------------------------------------------------------------

  const canAdvance = computed<boolean>(() => {
    if (step.value === 1) return parsedFolder.value !== null
    if (step.value === 2) return parsedFolder.value !== null && !blocked.value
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

    parserReport = result.validation
    showImportRules(result.data, true)

    parsedFolder.value = result.data
    parseErrors.value = []
    step.value = 2
  }

  /**
   * The check step is the last screen before the import, so it shows the rules
   * of the import: what stops it and what it leaves out. The parser can report
   * the same thing as a warning. One message is enough.
   */
  function showImportRules(folder: TripFolder, isNewTrip: boolean): void {
    const rules = validateForImport(folder, { isNewTrip })
    const known = new Set(parserReport.errors.map((error) => error.message))
    const stopping = new Set<string>(rules.errors.map((error) => error.code))
    const warnings = parserReport.warnings.filter(
      (warning) => !stopping.has(warning.code),
    )
    const warned = new Set(warnings.map((warning) => warning.code))
    validationResult.value = {
      errors: [
        ...parserReport.errors,
        ...rules.errors.filter((error) => !known.has(error.message)),
      ],
      warnings: [
        ...warnings,
        ...rules.warnings.filter((warning) => !warned.has(warning.code)),
      ],
    }
    blocked.value = rules.errors.length > 0
  }

  /** The import has stricter rules for a trip that is saved already. */
  async function checkAgainstSaved(
    existsBySlug: (slug: string) => Promise<boolean>,
  ): Promise<void> {
    const folder = parsedFolder.value
    if (!folder) return
    try {
      const saved = await existsBySlug(folder.trip.slug)
      // The person can choose other files while this runs.
      if (saved && parsedFolder.value === folder) {
        showImportRules(folder, false)
      }
    } catch (error) {
      // The import reports a database fault itself.
      logger.error('[import] could not look for a saved trip', error)
    }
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
    blocked.value = false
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
    checkAgainstSaved,
    processInput,
    clearErrors,
    reset,
  }
}
