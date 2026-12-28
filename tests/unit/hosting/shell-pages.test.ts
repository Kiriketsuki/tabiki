// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import shell from '../../../capacitor.config'
import {
  contentRule,
  withoutWindows,
  withRule,
} from '../../../scripts/shell-pages.mjs'
import viteConfig from '../../../vite.config'

const read = (name: string) =>
  readFileSync(new URL(`../../../${name}`, import.meta.url), 'utf8')

describe('the pages inside a phone app', () => {
  const rule = contentRule(JSON.parse(read('firebase.json')))
  const page = withRule(read('index.html'), rule)

  it('keep the values of the bridge out of both phone logs', () => {
    expect(shell.android?.loggingBehavior ?? shell.loggingBehavior).toBe('none')
    expect(shell.ios?.loggingBehavior ?? shell.loggingBehavior).toBe('none')
  })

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

  it('stop the build when the page or the rule changed its form', () => {
    expect(() => withRule('<html></html>', rule)).toThrow('new start')
    expect(() => contentRule({ hosting: { headers: [] } })).toThrow('rule')
  })
})
