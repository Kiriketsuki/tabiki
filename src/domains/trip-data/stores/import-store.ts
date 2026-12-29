import { plainReason } from '@/domains/trip-data/services/plain-error'
import { recordFault } from '@/shared/report-log'
import { measure } from '@/shared/measure' // @measure
import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { TripFolder } from '@/lib/trkip-format'
import type { FullTrip } from '@/domains/trip/models/persisted'
import type {
  ImportPhase,
  ImportResult,
  MergePlan,
  DayChoice,
} from '@/domains/trip-data/types/import-types'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { findMissingFiles } from '@/domains/trip-data/services/file-copies'
import {
  computeMergePlan,
  applyMergePlan,
} from '@/domains/trip-data/services/merge-service'
import { applyChoices } from '@/domains/trip-data/services/merge-choices'
import type { MoveDecisions } from '@/domains/trip-data/services/moved-stops'

export const IMPORT_FAILED = 'Tabiki could not import the trip. Try again.'
const MERGE_FAILED = 'Tabiki could not save the trip. Try again.'

/**
 * useImportStore — manages the lifecycle of a .trkip import operation.
 *
 * Phase transitions:
 *   idle → validating → done           (clean import)
 *   idle → validating → error          (parse/validation failure or exception)
 *   idle → validating → conflict       (slug already exists)
 *   conflict → previewing → applying → done  (user reviews and confirms merge)
 *   previewing → error                 (applyMergePlan throws)
 *   error → applying → done            (the user applies the same plan again)
 *   * → idle                           (reset)
 */
export const useImportStore = defineStore('import', () => {
  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const phase = ref<ImportPhase>('idle')
  const importResult = ref<ImportResult | null>(null)
  const mergePlan = ref<MergePlan | null>(null)
  const error = ref<string | null>(null)

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  /**
   * Initiates an import from a map of raw .trkip file content.
   * Handles parse, validation, conflict detection, and persistence in one shot.
   */
  async function startImport(
    input: Map<string, string>,
    db: ISqliteAdapter,
    findExistingTrip: (slug: string) => Promise<FullTrip | null>,
    existsBySlug: (slug: string) => Promise<boolean>,
  ): Promise<void> {
    if (phase.value !== 'idle') return
    phase.value = 'validating'
    error.value = null
    importResult.value = null
    mergePlan.value = null

    const imported = measure?.('import') // @measure
    try {
      const service = new ImportService(db, findExistingTrip, existsBySlug)
      const result = await service.importTrip(input)
      imported?.(result.status === 'error') // @measure
      importResult.value = result

      if (result.status === 'success') {
        phase.value = 'done'
      } else if (result.status === 'conflict') {
        phase.value = 'conflict'
      } else {
        phase.value = 'error'
        error.value = result.errors.map((e) => e.message).join(' ')
      }
    } catch (e: unknown) {
      imported?.(true) // @measure
      phase.value = 'error'
      error.value = plainReason(e, IMPORT_FAILED)
    } finally {
      if (phase.value === 'error') recordFault('fault:import')
    }
  }

  /**
   * Computes a merge plan from the conflict result and transitions to 'previewing'.
   * Call this after startImport returns phase === 'conflict'.
   * Enforced: no-op if phase !== 'conflict'.
   */
  function prepareMerge(incoming: TripFolder, existing: FullTrip): void {
    if (phase.value !== 'conflict') return
    phase.value = 'previewing'
    mergePlan.value = computeMergePlan(incoming, existing)
  }

  /**
   * Applies the current merge plan with the choices that the person made for each day.
   * Transitions through 'applying' → 'done' on success, or 'error' on failure.
   * Enforced: no-op if phase !== 'previewing'.
   */
  async function executeMerge(
    choices: ReadonlyMap<string, DayChoice>,
    db: ISqliteAdapter,
    moves: MoveDecisions = new Map(),
  ): Promise<void> {
    // A failed write rolls back, so the same plan can run again.
    const retry = phase.value === 'error' && mergePlan.value !== null
    if (phase.value !== 'previewing' && !retry) return
    if (!mergePlan.value) {
      phase.value = 'error'
      error.value = MERGE_FAILED
      return
    }

    phase.value = 'applying'

    try {
      const { plan, resolutions } = applyChoices(
        mergePlan.value,
        choices,
        moves,
      )
      const result = importResult.value
      const fileCopies =
        result?.status === 'conflict' ? result.fileCopies : undefined
      const trip = await applyMergePlan(plan, resolutions, db, { fileCopies })
      importResult.value = {
        status: 'success',
        trip,
        warnings: importResult.value?.warnings ?? [],
        missingFiles: await findMissingFiles(db, trip.id),
      }
      phase.value = 'done'
    } catch (e: unknown) {
      recordFault('fault:merge')
      phase.value = 'error'
      error.value = plainReason(e, MERGE_FAILED)
    }
  }

  /**
   * Resets the store to its initial idle state.
   * Use this after the user dismisses the import UI or starts a new import.
   */
  function reset(): void {
    phase.value = 'idle'
    importResult.value = null
    mergePlan.value = null
    error.value = null
  }

  // ---------------------------------------------------------------------------
  // Public surface
  // ---------------------------------------------------------------------------

  return {
    // State
    phase,
    importResult,
    mergePlan,
    error,
    // Actions
    startImport,
    prepareMerge,
    executeMerge,
    reset,
  }
})
