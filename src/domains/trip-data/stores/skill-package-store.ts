import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type {
  SkillPackageResult,
  SkillPackagePhase,
} from '@/domains/trip-data/types/export-types'
import { SkillPackageService } from '@/domains/trip-data/services/skill-package-service'
import {
  exportToZip,
  downloadZip,
} from '@/domains/trip-data/adapters/zip-adapter'
import { flattenForClipboard } from '@/domains/trip-data/templates/clipboard-template'

/**
 * useSkillPackageStore — manages the lifecycle of a skill package export.
 *
 * Phase transitions:
 *   idle → building → complete         (successful build)
 *   idle → building → error            (build throws)
 *   * → idle                           (reset)
 *
 * Delivery actions (zip download, clipboard copy) run while phase is 'complete'.
 * If they fail, error.value is set but phase stays 'complete' — the package
 * was built successfully and can still be delivered via a different method.
 */
export const useSkillPackageStore = defineStore('skill-package', () => {
  const phase = ref<SkillPackagePhase>('idle')
  const result = ref<SkillPackageResult | null>(null)
  const error = ref<string | null>(null)

  async function buildPackage(
    slug: string,
    userPrompt: string | undefined,
    findWithEverything: (slug: string) => Promise<FullTrip | null>,
  ): Promise<void> {
    if (phase.value !== 'idle') return
    phase.value = 'building'
    error.value = null

    try {
      const service = new SkillPackageService(findWithEverything)
      const packageResult = await service.buildPackage(slug, userPrompt)
      result.value = packageResult
      phase.value = 'complete'
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Build failed'
      phase.value = 'error'
    }
  }

  async function downloadAsZip(): Promise<void> {
    if (phase.value !== 'complete' || !result.value) return

    try {
      // Reuse zip adapter but with trkip-skill/ as root folder
      const zipResult = {
        files: result.value.files,
        tripSlug: 'trkip-skill',
        exportedAt: result.value.exportedAt,
        dayCount: result.value.dayCount,
        itemCount: result.value.itemCount,
      }
      const blob = exportToZip(zipResult)
      await downloadZip(blob, 'trkip-skill.zip')
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Zip failed'
    }
  }

  async function copyToClipboard(): Promise<void> {
    if (phase.value !== 'complete' || !result.value) return

    try {
      const text = flattenForClipboard(result.value.files)
      await navigator.clipboard.writeText(text)
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Clipboard copy failed'
    }
  }

  function reset(): void {
    phase.value = 'idle'
    result.value = null
    error.value = null
  }

  return {
    phase,
    result,
    error,
    buildPackage,
    downloadAsZip,
    copyToClipboard,
    reset,
  }
})
