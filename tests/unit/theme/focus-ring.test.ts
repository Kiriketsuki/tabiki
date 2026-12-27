/**
 * Issue 188: a person with a keyboard must see where the focus is. base.css
 * draws the ring. A file that takes the outline away can hide it, so no file
 * may do that more often than it does today, and a new file never.
 */
// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// These lines were here before the check. Lower a number when you repair one.
const TODAY: Record<string, number> = {
  'src/app/components/RadialFab.vue': 1,
  'src/domains/budget/components/BudgetSetupForm.vue': 1,
  'src/domains/budget/components/CategoryAllocationInput.vue': 1,
  'src/domains/budget/components/CurrencyPicker.vue': 1,
  'src/domains/itinerary/components/DayInkStrip.vue': 1,
  'src/domains/itinerary/components/ItemInlineEditor.vue': 3,
  'src/domains/itinerary/components/ItemModal.vue': 11,
  'src/domains/itinerary/components/SheetBookingsTab.vue': 1,
  'src/domains/map/components/MapLayerControl.vue': 2,
  'src/domains/map/components/PinBottomSheet.vue': 1,
  'src/domains/map/components/StreetLevelViewerPanel.vue': 1,
  'src/domains/trip-data/components/FormWizardDays.vue': 2,
  'src/domains/trip-data/components/FormWizardItems.vue': 1,
  'src/domains/trip-data/components/FormWizardTrip.vue': 1,
  'src/domains/trip-data/components/InputStep.vue': 1,
  'src/domains/trip-data/components/PasteTab.vue': 1,
  'src/styles/base.css': 1,
}

const NO_OUTLINE = /outline-none|outline:\s*(?:none|0)\b/

describe('the focus ring', () => {
  it('is not taken away in a new place', () => {
    const more = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map((path) => 'src/' + path.replaceAll('\\', '/'))
      .filter((path) => /\.(vue|css)$/.test(path))
      .flatMap((path) => {
        const count = readFileSync(join(path), 'utf8')
          .split('\n')
          .filter((line) => NO_OUTLINE.test(line)).length
        return count > (TODAY[path] ?? 0) ? [`${path}: ${count} lines`] : []
      })

    expect(more).toEqual([])
  })
})
