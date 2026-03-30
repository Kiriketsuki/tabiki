import type { FullTrip } from '@/domains/trip/models/persisted'
import type { SkillPackageResult } from '@/domains/trip-data/types/export-types'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { generateSkillMd } from '@/domains/trip-data/templates/skill-template'
import { generateReadmeMd } from '@/domains/trip-data/templates/readme-template'
import cheatsheetContent from '@/../docs/trkip-format-cheatsheet.md?raw'

export class SkillPackageService {
  constructor(
    private readonly findWithEverything: (
      slug: string,
    ) => Promise<FullTrip | null>,
  ) {}

  async buildPackage(
    slug: string,
    userPrompt?: string,
  ): Promise<SkillPackageResult> {
    // 1. Load FullTrip
    const fullTrip = await this.findWithEverything(slug)
    if (fullTrip === null) {
      throw new Error(`Trip "${slug}" not found`)
    }

    // 2. Export trip via ExportService (reuse existing pipeline, no re-fetch)
    const exportService = new ExportService(() => Promise.resolve(fullTrip))
    const exportResult = await exportService.exportTrip(slug)

    // 3. Generate template files
    const skillMd = generateSkillMd(fullTrip, userPrompt)
    const readmeMd = generateReadmeMd(fullTrip.trip.name)

    // 4. Assemble files map
    const files = new Map<string, string>()
    files.set('README.md', readmeMd)
    files.set('skill.md', skillMd)
    files.set('context/schema.md', cheatsheetContent)

    // 5. Add trip.trkip and day files from export result under context/
    for (const [filename, content] of exportResult.files) {
      if (filename === 'trip.trkip') {
        files.set('context/trip.trkip', content)
      } else {
        // day-*.trkip files go under context/existing/
        files.set(`context/existing/${filename}`, content)
      }
    }

    return {
      files,
      tripSlug: slug,
      tripName: fullTrip.trip.name,
      exportedAt: new Date().toISOString(),
      dayCount: exportResult.dayCount,
      itemCount: exportResult.itemCount,
    }
  }
}
