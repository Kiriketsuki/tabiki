import { ref, computed } from 'vue'
import type { TripFolder, ValidationResult } from '@/lib/trkip-format'
import type { ImportFileError } from '@/domains/trip-data/types/import-types'
import { parseFolder } from '@/lib/trkip-format'
import { explainTripFiles } from '@/domains/trip-data/services/trip-file-words'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'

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

  // ---------------------------------------------------------------------------
  // Computed
  // ---------------------------------------------------------------------------

  const canAdvance = computed<boolean>(() => {
    if (step.value === 1) return parsedFolder.value !== null
    if (step.value === 2) return parsedFolder.value !== null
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

    // The preview is the last screen before the import, so it also shows what
    // the import leaves out.
    const { warnings } = result.validation
    const known = new Set(warnings.map((warning) => warning.code))
    validationResult.value = {
      ...result.validation,
      warnings: [
        ...warnings,
        ...validateForImport(result.data, { isNewTrip: true }).warnings.filter(
          (warning) => !known.has(warning.code),
        ),
      ],
    }

    parsedFolder.value = result.data
    parseErrors.value = []
    step.value = 2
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
