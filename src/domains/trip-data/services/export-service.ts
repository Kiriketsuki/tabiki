import type { FullTrip } from '@/domains/trip/models/persisted'
import type { TripFolder } from '@/lib/trkip-format/types/common'
import type {
  ExportOptions,
  ExportResult,
  VerificationResult,
  FieldMismatch,
} from '@/domains/trip-data/types/export-types'
import type { ComplianceWarning } from '@/lib/trkip-format/obsidian/compliance'
import { reverseMapFolder } from '@/domains/trip-data/mappers/reverse-mapper'
import { serializeFolder } from '@/lib/trkip-format/serializer/folder-serializer'
import { parseFolder } from '@/lib/trkip-format/parser/folder-parser'
import { sanitizeForObsidian } from '@/lib/trkip-format/obsidian/compliance'

export class ExportService {
  constructor(
    private readonly findWithEverything: (
      slug: string,
    ) => Promise<FullTrip | null>,
  ) {}

  async exportTrip(
    slug: string,
    options?: ExportOptions,
  ): Promise<ExportResult> {
    // 1. Load FullTrip
    const fullTrip = await this.findWithEverything(slug)

    // 2. Throw if not found
    if (fullTrip === null) {
      throw new Error(`Trip "${slug}" not found`)
    }

    // 3. Reverse map to TripFolder (day filtering handled by reverseMapFolder)
    const tripFolder = reverseMapFolder(fullTrip, options)

    // 4. Serialize to Map<string, string>
    const serialized = serializeFolder(tripFolder)

    // 5. Optionally rename .trkip extensions to .trkip.md
    let files: Map<string, string>
    let complianceWarnings: readonly ComplianceWarning[] | undefined
    if (options?.md) {
      files = new Map()
      for (const [key, value] of serialized) {
        files.set(key.replace(/\.trkip$/, '.trkip.md'), value)
      }
      const complianceResult = sanitizeForObsidian(files)
      files = new Map(complianceResult.files)
      complianceWarnings = complianceResult.warnings
    } else {
      files = serialized
    }

    // 6. Count days and items
    const dayCount = tripFolder.days.length
    const itemCount = tripFolder.days.reduce(
      (sum, day) => sum + day.items.length,
      0,
    )

    // 7. Optional verification pass
    let verification: VerificationResult | undefined
    if (options?.verify) {
      verification = this.verify(tripFolder, files)
    }

    return {
      files,
      tripSlug: slug,
      exportedAt: new Date().toISOString(),
      dayCount,
      itemCount,
      ...(verification !== undefined ? { verification } : {}),
      ...(complianceWarnings !== undefined && complianceWarnings.length > 0
        ? { complianceWarnings }
        : {}),
    }
  }

  private verify(
    original: TripFolder,
    files: ReadonlyMap<string, string>,
  ): VerificationResult {
    // Re-parse the exported files — normalize keys back to .trkip for parser compatibility
    const parseInput = new Map<string, string>()
    for (const [key, value] of files) {
      parseInput.set(key.replace(/\.trkip\.md$/, '.trkip'), value)
    }

    const parseResult = parseFolder(parseInput)
    const mismatches: FieldMismatch[] = []

    if (parseResult.data === null) {
      mismatches.push({
        file: 'trip.trkip',
        field: 'parse',
        expected: 'valid folder',
        actual: 'parse failed',
      })
      return { passed: false, mismatches }
    }

    const parsed = parseResult.data

    // Compare trip-level fields
    const tripFile = 'trip.trkip'
    const tripFields = [
      'name',
      'slug',
      'start_date',
      'end_date',
      'home_currency',
      'status',
    ] as const
    for (const field of tripFields) {
      const expected = original.trip[field]
      const actual = parsed.trip[field]
      if (expected !== actual) {
        mismatches.push({ file: tripFile, field, expected, actual })
      }
    }

    // Compare day-level fields
    for (const originalDay of original.days) {
      const parsedDay = parsed.days.find(
        (d) => d.day_number === originalDay.day_number,
      )
      const dayFile = `day-${originalDay.day_number}.trkip`

      if (!parsedDay) {
        mismatches.push({
          file: dayFile,
          field: 'day',
          expected: originalDay.day_number,
          actual: undefined,
        })
        continue
      }

      const dayFields = ['date', 'day_number', 'title'] as const
      for (const field of dayFields) {
        const expected = originalDay[field]
        const actual = parsedDay[field]
        if (expected !== actual) {
          mismatches.push({ file: dayFile, field, expected, actual })
        }
      }
    }

    return { passed: mismatches.length === 0, mismatches }
  }
}
