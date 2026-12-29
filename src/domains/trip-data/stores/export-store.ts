import { ref } from 'vue'
import { defineStore } from 'pinia'
import { isPhoneApp } from '@/shared/phone-app'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type {
  ExportOptions,
  ExportResult,
  ExportPhase,
} from '@/domains/trip-data/types/export-types'
import { ExportService } from '@/domains/trip-data/services/export-service'
import {
  exportToZip,
  downloadZip,
} from '@/domains/trip-data/adapters/zip-adapter'

/**
 * useExportStore — manages the lifecycle of a .trkip export operation.
 *
 * Phase transitions:
 *   idle → exporting → complete         (successful export)
 *   idle → exporting → error            (export throws)
 *   complete → zipping → complete       (successful zip download)
 *   complete → zipping → error          (zip throws)
 *   * → idle                            (reset)
 */
export const useExportStore = defineStore('export', () => {
  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const phase = ref<ExportPhase>('idle')
  const result = ref<ExportResult | null>(null)
  const error = ref<string | null>(null)

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  async function exportTrip(
    slug: string,
    options: ExportOptions | undefined,
    findWithEverything: (slug: string) => Promise<FullTrip | null>,
  ): Promise<void> {
    if (phase.value !== 'idle') return
    phase.value = 'exporting'
    error.value = null

    try {
      const service = new ExportService(findWithEverything)
      const exportResult = await service.exportTrip(slug, options)
      result.value = exportResult
      phase.value = 'complete'
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Export failed'
      phase.value = 'error'
    }
  }

  async function downloadAsZip(exportResult?: ExportResult): Promise<void> {
    if (phase.value !== 'complete') return
    const target = exportResult ?? result.value
    if (!target) return
    phase.value = 'zipping'

    try {
      const blob = exportToZip(target)
      await downloadZip(
        blob,
        isPhoneApp() ? 'tabiki-trip.zip' : `${target.tripSlug}.zip`,
      )
      phase.value = 'complete'
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Zip failed'
      phase.value = 'error'
    }
  }

  function reset(): void {
    phase.value = 'idle'
    result.value = null
    error.value = null
  }

  // ---------------------------------------------------------------------------
  // Public surface
  // ---------------------------------------------------------------------------

  return { phase, result, error, exportTrip, downloadAsZip, reset }
})
