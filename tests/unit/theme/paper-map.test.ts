import { readFileSync } from 'node:fs'
import { describe, expect, it, onTestFinished } from 'vitest'
import { paperInks } from '@/styles/paper-inks'

const css = (file: string) => readFileSync(`src/styles/${file}.css`, 'utf8')

// Exercise the same selectors as the app without loading a map or a web font.
function sheet(theme: 'light' | 'dark') {
  const style = document.createElement('style')
  style.textContent = css('paper')
  document.head.append(style)
  const surface = document.createElement('div')
  surface.dataset.theme = theme
  document.body.append(surface)
  onTestFinished(() => {
    surface.remove()
    style.remove()
  })
  const values = getComputedStyle(surface)
  // The grid test checks the var() links without loading the spacing and font values.
  const root = Array.from(style.sheet?.cssRules ?? []).find(
    (rule): rule is CSSStyleRule =>
      rule instanceof CSSStyleRule && rule.selectorText === ':root',
  )
  return (name: string) =>
    (
      values.getPropertyValue('--paper-' + name) ||
      root?.style.getPropertyValue('--paper-' + name) ||
      ''
    ).trim()
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('paper map values', () => {
  it('shares the old grid and leaves the live theme alone', () => {
    const ink = sheet('light')
    expect(css('base')).toContain("@import './paper.css'")
    const tokens = css('tokens')
    for (const [name, step] of Object.entries({
      unit: 1,
      gap: 2,
      margin: 4,
      section: 6,
      hit: 12,
    })) {
      expect(ink(name)).toBe(`var(--space-${step})`)
      expect(tokens).toContain(`--space-${step}: ${step * 4}px;`)
    }
    for (const [name, size] of Object.entries({
      small: '0.8125rem/1.25rem',
      text: '1.0625rem/1.5rem',
      title: '2rem/2.5rem',
    })) {
      expect(ink(name)).toContain(size)
    }
    expect(css('paper')).not.toMatch(/^\s*(?!--paper-)[\w-]+\s*:/m)
  })

  for (const [name, theme] of [
    ['day', 'light'],
    ['night', 'dark'],
  ] as const) {
    it(`gives the ${name} map and the page the same inks`, () => {
      const read = sheet(theme)
      for (const [key, value] of Object.entries(paperInks[name]))
        expect(read(key), key).toBe(value)
      for (const [foreground, background] of [
        ['ink', 'bg'],
        ['quiet', 'bg'],
        ['pen', 'bg'],
        ['stamp', 'bg'],
        ['ink', 'panel'],
        ['quiet', 'panel'],
        ['pen', 'panel'],
        ['ticket-ink', 'ticket'],
        ['ticket-stamp', 'ticket'],
        ['tape-ink', 'tape'],
      ]) {
        const a = luminance(read(foreground))
        const b = luminance(read(background))
        expect(
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          `${foreground} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})
