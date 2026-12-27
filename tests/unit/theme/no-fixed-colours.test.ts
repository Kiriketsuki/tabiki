/**
 * Issue 52: a fixed colour does not follow the theme. Use a token from
 * src/styles/tokens.css.
 */
// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Nothing imports these files. Issue: delete them.
const UNUSED = [
  'BookingListView.vue',
  'ItemListFallbackView.vue',
  'MapResizablePanel.vue',
  'TimelinePlaybackBar.vue',
  'TimelineStrip.vue',
  'TimelineTooltip.vue',
]

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const FIXED = new RegExp(
  `\\b(?:bg|text|border|ring|from|via|to|divide|placeholder|accent|outline|fill|stroke|caret|decoration)-(?:(?:${PALETTE})-\\d+|white\\b|black\\b)|(?:^|[\\s;"'])color:\\s*(?:white|black)\\b|[?:]\\s*'(?:white|black)'|(?<![-\\w])color:\\s*'?oklch\\(|^\\s*color:\\s*(?:#|rgb|var\\([^)]*,\\s*#)|(?:bg|text|border)-\\[#`,
)

describe('fixed colours', () => {
  it('are not in the source of a screen', () => {
    const found = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map((path) => path.replaceAll('\\', '/'))
      .filter((path) => /\.(vue|ts|css)$/.test(path))
      .filter((path) => !path.includes('__tests__'))
      .filter((path) => !UNUSED.includes(path.split('/').pop() ?? ''))
      .flatMap((path) =>
        readFileSync(join('src', path), 'utf8')
          .split('\n')
          .flatMap((line, index) =>
            FIXED.test(line) ? [`${path}:${index + 1} ${line.trim()}`] : [],
          ),
      )

    expect(found).toEqual([])
  })
})
