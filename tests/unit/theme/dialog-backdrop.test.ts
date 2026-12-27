/**
 * Issue 94: --color-ink is light in the dark theme, so a backdrop that mixes it
 * puts a light veil over the page.
 */
// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const DIALOGS = [
  'src/domains/trip/components/NewTripModal.vue',
  'src/domains/trip-data/components/RestoreDialog.vue',
]

describe('dialog backdrop', () => {
  it.each(DIALOGS)('uses the scrim token in %s', (file) => {
    const rule = /__backdrop\s*\{[^}]*\}/.exec(readFileSync(file, 'utf8'))?.[0]

    expect(rule).toContain('background: var(--color-scrim);')
  })
})
