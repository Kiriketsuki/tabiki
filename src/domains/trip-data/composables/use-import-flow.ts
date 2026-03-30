import { ref, computed } from 'vue'
import type { TripFolder, ValidationResult } from '@/lib/trkip-format'
import { parseFolder } from '@/lib/trkip-format'

export function useImportFlow() {
  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const step = ref<1 | 2 | 3>(1)
  const inputData = ref<Map<string, string> | null>(null)
  const parsedFolder = ref<TripFolder | null>(null)
  const validationResult = ref<ValidationResult | null>(null)
  const parseErrors = ref<Array<{ file: string; error: string }>>([])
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

    const result = parseFolder(inputData.value)
    validationResult.value = result.validation

    if (result.data === null) {
      parsedFolder.value = null
      parseErrors.value = result.validation.errors
        .filter((e) => e.code === 'PARSE_ERROR')
        .map((e) => ({
          file: e.field ?? 'unknown',
          error: e.message,
        }))
      return
    }

    parsedFolder.value = result.data
    parseErrors.value = []
    step.value = 2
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
    reset,
  }
}
