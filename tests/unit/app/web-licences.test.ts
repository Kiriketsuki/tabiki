// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { mapParts } from '../../../scripts/licences/bundled'
import { noticesFor, webLicences } from '../../../scripts/web-licences'

it('keeps the list for the phone when the test build runs next', () => {
  const { apply } = webLicences()
  if (typeof apply !== 'function') throw new Error('Missing build check.')
  expect(apply({}, { command: 'build', mode: 'production' })).toBe(true)
  expect(apply({}, { command: 'build', mode: 'measure' })).toBe(false)
  expect(apply({}, { command: 'serve', mode: 'development' })).toBe(false)
})

it('checks the exact versions inside each published map', () => {
  for (const [map, sdf, geo] of [
    ['5.22.0', '2.0.7', '6.0.4'],
    ['5.24.2', '2.1.0', '6.1.0'],
  ]) {
    expect(mapParts(map)).toEqual(
      expect.arrayContaining([
        { name: '@mapbox/tiny-sdf', version: sdf },
        { name: '@maplibre/geojson-vt', version: geo },
      ]),
    )
  }
  expect(() => mapParts('6.0.0')).toThrow('Check the lock files')
})

it('takes the version and terms of the exact package that Vite used', () => {
  const { parts, texts } = noticesFor([
    'node_modules/vue/dist/vue.runtime.esm-bundler.js',
    'node_modules/vue/dist/vue.runtime.esm-bundler.js',
    'node_modules/vue-router/node_modules/@vue/devtools-api/lib/esm/index.js',
    'src/app/router.ts',
  ])
  const vue = parts.find((part) => part.name === 'vue')!
  expect(parts).toHaveLength(2)
  expect(texts[vue.text]).toBe(readFileSync('node_modules/vue/LICENSE', 'utf8'))
  expect(parts).toContainEqual(
    expect.objectContaining({ name: '@vue/devtools-api', version: '6.6.4' }),
  )
  expect(() => noticesFor(['node_modules/missing-part/index.js'])).toThrow()
})

it('keeps the licences that come inside the map and ticket tools', () => {
  const { parts, texts } = noticesFor([
    'node_modules/maplibre-gl/dist/maplibre-gl.js',
    'node_modules/pdfjs-dist/build/pdf.min.mjs?url',
  ])
  const versions = parts.map(({ name, version }) => `${name}@${version}`)
  const map = parts.find((part) => part.name === 'maplibre-gl')!
  for (const { name, version } of mapParts(map.version))
    expect(versions).toContain(`${name}@${version}`)
  const pdf = parts.find((part) => part.name === 'pdfjs-dist')!
  for (const file of [
    'cmaps/LICENSE',
    'standard_fonts/LICENSE_FOXIT',
    'wasm/LICENSE_OPENJPEG',
  ]) {
    expect(texts[pdf.text]).toContain(
      readFileSync(`node_modules/pdfjs-dist/${file}`, 'utf8'),
    )
  }
})

it('reads the licence from wa-sqlite even though the manifest omits it', () => {
  const { parts, texts } = noticesFor(['node_modules/wa-sqlite/src/VFS.js'])
  expect(parts[0].licence).toBe('MIT')
  expect(texts[0]).toBe(readFileSync('node_modules/wa-sqlite/LICENSE', 'utf8'))
})

it('checks the data versions and the SQLite inside the web copy', () => {
  const files = [
    'node_modules/@photostructure/tz-lookup/tz.js',
    'src/domains/trip/places/places.txt?raw',
  ]
  const wasm = readFileSync('node_modules/wa-sqlite/dist/wa-sqlite-async.wasm')
  const { parts } = noticesFor(files, wasm)
  const names = parts.map(({ name }) => name)
  expect(names).toEqual(
    expect.arrayContaining([
      'Time zone boundaries',
      'Wikidata places',
      'SQLite (WebAssembly)',
    ]),
  )
  expect(() => noticesFor([], wasm.subarray(0, 10))).toThrow('SQLite')
})

it('distinguishes the name in the map package from its other notices', () => {
  const { parts, texts } = noticesFor([
    'node_modules/@maplibre/maplibre-gl-style-spec/dist/index.mjs',
    'node_modules/@maplibre/vt-pbf/dist/index.js',
  ])
  const style = parts.find((part) => part.name.endsWith('style-spec'))!
  expect(style.licence).toContain('ISC in package.json')
  for (const part of parts) {
    expect(part.licence).toContain('BSD-3-Clause')
    expect(part.licence).toContain('MIT')
    expect(texts[part.text]).toContain('Neither the name')
    expect(texts[part.text]).toContain('Permission is hereby granted')
  }
})

it('uses the app version and the version of its own font', () => {
  const { parts, texts } = noticesFor([], undefined, '2.13.4')
  expect(parts).toEqual([
    { name: 'Tabiki', version: '2.13.4', licence: 'MIT', text: 0 },
    { name: 'Tabiki Hand', version: '1.000', licence: 'MIT', text: 0 },
  ])
  expect(texts).toEqual([readFileSync('LICENSE', 'utf8')])
})
