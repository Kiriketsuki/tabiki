// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  contentRule,
  withoutHints,
  withoutWindows,
  withRule,
} from '../../../scripts/shell-pages.mjs'
import viteConfig from '../../../vite.config'

const read = (name: string) =>
  readFileSync(new URL(`../../../${name}`, import.meta.url), 'utf8')

describe('the pages inside a phone app', () => {
  const rule = contentRule(JSON.parse(read('firebase.json')))
  const page = withRule(read('index.html'), rule)

  it('hold the same rule as the web server, before the first script', () => {
    expect(rule).toBe(viteConfig.server?.headers?.['Content-Security-Policy'])
    const place = page.indexOf(`content="${rule}"`)
    expect(place).toBeGreaterThan(0)
    expect(place).toBeLessThan(page.indexOf('<script'))
    expect(page.match(/Content-Security-Policy" content/g)).toHaveLength(1)
  })

  it('give no advice about other windows', () => {
    const page = withoutWindows(read('index.html'))
    expect(page).toContain('This takes longer than usual.')
    expect(page).not.toContain('windows')
    expect(() => withoutWindows(page)).toThrow('advice')
  })

  it('ask for no file of the web start, because the phone has its own database', () => {
    const page = withoutHints(
      '<title>Tabiki</title>\n    <link rel="preload" href="/a.wasm" data-start-hint>\n    <link rel="icon" href="/favicon.ico" />',
    )
    expect(page).toBe(
      '<title>Tabiki</title>\n    <link rel="icon" href="/favicon.ico" />',
    )
    expect(() => withoutHints(page)).toThrow('hints')
  })

  it('stop the build when the page or the rule changed its form', () => {
    expect(() => withRule('<html></html>', rule)).toThrow('new start')
    expect(() => contentRule({ hosting: { headers: [] } })).toThrow('rule')
  })
})
