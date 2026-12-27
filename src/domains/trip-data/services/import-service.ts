import { rethrowSaveError } from '@/shared/db/storage-full'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import {
  withAttachmentAccess,
  cleanAttachments,
} from '@/domains/booking/services/attachment-cleanup'
import type { TripFolder } from '@/lib/trkip-format'
import type { PersistedTrip, FullTrip } from '@/domains/trip/models/persisted'
import type { ImportResult } from '@/domains/trip-data/types/import-types'
import { parseFolder } from '@/lib/trkip-format'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import { findBudgetConflict } from '@/domains/trip-data/validators/budget-currency'
import { explainTripFiles } from './trip-file-words'
import { requireUnchanged } from './unchanged-trip'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import { buildInsertStatements } from '@/domains/trip-data/builders/statement-builder'
import { buildImportReplace } from '@/domains/trip-data/builders/import-replace-builder'

export class ImportService {
  constructor(
    private readonly db: ISqliteAdapter,
    private readonly findExistingTrip: (
      slug: string,
    ) => Promise<FullTrip | null>,
    private readonly existsBySlug: (slug: string) => Promise<boolean>,
  ) {}

  async importTrip(input: Map<string, string>): Promise<ImportResult> {
    // Step 1: Parse
    const parsed = parseFolder(input)
    const parseResult = {
      data: parsed.data,
      validation: explainTripFiles(parsed.validation),
    }

    if (parseResult.data === null) {
      return {
        status: 'error',
        errors: parseResult.validation.errors,
        warnings: parseResult.validation.warnings,
      }
    }

    const folder = parseResult.data

    // Step 2: Validate. The rules for a trip that is already here are stricter.
    const exists = await this.existsBySlug(folder.trip.slug)
    const validation = validateForImport(folder, { isNewTrip: !exists })
    const allWarnings = [
      ...parseResult.validation.warnings,
      ...validation.warnings,
    ]

    if (validation.errors.length > 0) {
      return {
        status: 'error',
        errors: validation.errors,
        warnings: allWarnings,
      }
    }

    // Step 3: Check for slug conflict
    if (exists) {
      const existingTrip = await this.findExistingTrip(folder.trip.slug)

      if (existingTrip !== null) {
        const budgetConflict = findBudgetConflict(existingTrip, folder.trip)
        return {
          status: 'conflict',
          existing: existingTrip,
          incoming: folder,
          warnings: budgetConflict
            ? [...allWarnings, budgetConflict]
            : allWarnings,
        }
      }

      // Slug exists but trip could not be loaded — data inconsistency
      return {
        status: 'error',
        errors: [
          {
            code: 'PARSE_ERROR',
            severity: 'error',
            field: 'slug',
            message:
              'Tabiki could not open your saved trip. Reload and try again.',
          },
        ],
        warnings: allWarnings,
      }
    }

    // Step 4: Map and persist
    const now = new Date().toISOString()
    const entities = mapTripFolder(folder, now)
    const statements = buildInsertStatements(entities)
    await withAttachmentAccess(() => this.db.executeBatch(statements))

    return {
      status: 'success',
      trip: entities.trip,
      warnings: allWarnings,
    }
  }

  async replaceTrip(slug: string, folder: TripFolder): Promise<PersistedTrip> {
    if (slug !== folder.trip.slug) {
      throw new Error(
        `replaceTrip: slug mismatch — expected "${folder.trip.slug}", got "${slug}"`,
      )
    }
    const validation = validateForImport(folder)
    if (validation.errors.length > 0) {
      throw new Error(
        `replaceTrip: validation failed — ${validation.errors.map((e) => e.message).join(', ')}`,
      )
    }
    const existing = await this.findExistingTrip(slug)
    if (existing === null) {
      throw new Error(`replaceTrip: trip "${slug}" does not exist`)
    }
    const { trip, statements } = buildImportReplace(
      existing,
      folder,
      new Date().toISOString(),
    )
    await withAttachmentAccess(() =>
      this.db.executeBatch([...statements], requireUnchanged(existing)),
    ).catch(rethrowSaveError)
    await cleanAttachments(this.db)
    return trip
  }
}
