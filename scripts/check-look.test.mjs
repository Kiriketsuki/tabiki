import { test } from 'node:test'
import assert from 'node:assert/strict'
import { additions, findings } from './check-look.mjs'

test('only the shared sources own map colours and stamp geometry', () => {
  const ink = "export const water = '#346080'"
  assert.deepEqual(findings('src/styles/map-inks.ts', ink), [])
  assert.deepEqual(
    findings('src/styles/tabiki-hand.css', '.stamp {width: 6px}'),
    [],
  )
  const service = 'src/domains/map/services/atlas.ts'
  assert.deepEqual(findings(service, "line('border', 'boundary', ink)"), [])
  assert.equal(findings(service, ink).length, 1)
  const component = 'src/domains/map/components/MapCanvas.vue'
  const source =
    '<template><div class="border" :class="on ? \'ring\' : \'\'"/></template><style>.map {padding: 5px; color: #346080}</style>'
  assert.equal(additions([], findings(component, source)).length, 4)
})

test('only the same finding can use its old allowance', () => {
  const read = (css) => findings('row.css', '.row {' + css + '}')
  const old = read('gap: 12px; padding: 8px')
  assert.equal(additions(old, read('gap:12px')).length, 0)
  assert.equal(additions(old, read('gap:12px; gap:12px')).length, 1)
  assert.equal(additions(old, read('padding:12px')).length, 1)
  assert.equal(additions(old, read('gap:4px')).length, 1)
  assert.equal(additions([], old).length, 2)
})

test('reads style blocks, bound classes, inline styles and script literals', () => {
  const rows = findings(
    'Trip.vue',
    `<template>
    <button class="py-2 sm:rounded-lg" :class="{ 'text-xs': small }"
      :style="{ marginTop: '7px' }" style="border: 1px solid red">Plan</button>
  </template>
  <script setup>const size = 'text-[13px]'</script>
  <style>.trip { color: #abcdef; line-height: 1.4; }</style>`,
  )
  assert.deepEqual(rows.map((row) => row.line).sort(), [2, 2, 2, 3, 3, 5, 6, 6])
})

test('detects extra border, colour and type forms', () => {
  assert.equal(
    findings(
      'day.ts',
      "const style = { lineHeight: 1.4, backgroundColor: 'navy' }",
    ).length,
    2,
  )
  const css =
    '.day {border-radius: .5rem; outline: thin solid; color: navy; background: oklch(0.3 0 0); font-size: 90%; width:calc(100% - 6px)}'
  assert.equal(findings('day.css', css).length, 6)
  assert.equal(
    findings(
      'tabs.ts',
      "const classes = 'gap-2.5 focus:ring-2 bg-red-500 text-white'",
    ).length,
    4,
  )
})

test('allows tokens, resets, diagram geometry, comments and unrelated strings', () => {
  const source = `<template>
    <svg viewBox="0 0 24 24"><path d="M4 4L8 8" stroke="currentColor"/></svg>
    <div class="text-left bg-paper bg-[color:var(--paper-bg)] gap-[var(--paper-gap)]" :style="{color: ink}">12px</div>
  </template>
  <style>/* gap: 4px */ .x{padding:0; border:var(--paper-line);font:var(--paper-text); color:currentColor; gap: var(--paper-gap)}</style>`
  assert.deepEqual(findings('Trip.vue', source), [])
})
