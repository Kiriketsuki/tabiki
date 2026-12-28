import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { mapParts } from '../../scripts/licences/bundled'
import type { noticesFor } from '../../scripts/web-licences'

const read = (file: string) => readFileSync(file, 'utf8')

test('the phone notices cover the packages that made the pages', () => {
  const { parts, texts } = JSON.parse(
    read('build/licences/web.json'),
  ) as ReturnType<typeof noticesFor>
  const files = JSON.parse(read('build/licences/modules.json')) as string[]
  const lock = JSON.parse(read('package-lock.json')) as {
    packages: Record<string, { version: string }>
  }
  const names = parts.map(({ name, version }) => `${name}@${version}`)
  console.log(`The phone pages list ${names.length} parts.`, names.sort())
  expect(new Set(names).size).toBe(parts.length)
  for (const { text } of parts)
    expect(texts[text].trim().length).toBeGreaterThan(100)

  // Compare the lock with the output, including nested copies at another version.
  const expected = new Set([
    `Tabiki@${process.env.APP_VERSION || lock.packages[''].version}`,
    'Tabiki Hand@1.000',
    'Time zone boundaries@2026f',
    'SQLite (WebAssembly)@3.44.0',
    `Wikidata places@${read('src/domains/trip/places/places.txt').split('\f')[0]}`,
  ])
  for (const [dir, { version }] of Object.entries(lock.packages)) {
    if (!dir) continue
    const used = files.some((id) => {
      const path = id.replaceAll('\\', '/')
      const index = path.indexOf('node_modules/')
      const file = path.slice(index)
      if (!file.startsWith(dir + '/') && file !== dir) return false
      return !file.slice(dir.length).includes('/node_modules/')
    })
    if (used) expected.add(`${dir.split('node_modules/').at(-1)}@${version}`)
  }
  // The lock of Tabiki cannot tell us what MapLibre put inside its files.
  const map = lock.packages['node_modules/maplibre-gl']
  for (const { name, version } of mapParts(map.version))
    expected.add(`${name}@${version}`)
  expect(new Set(names)).toEqual(expected)

  const packages = parts.map(({ name }) => name)
  // Vite can omit the entry file of Vue. The runtime still makes the pages.
  expect(packages).toEqual(
    expect.arrayContaining([
      '@vue/runtime-core',
      '@vue/runtime-dom',
      'maplibre-gl',
      'pdfjs-dist',
      'wa-sqlite',
      'tailwindcss',
      '@fontsource/jetbrains-mono',
      '@fontsource/source-sans-3',
    ]),
  )
  const font = parts.find((part) => part.name === '@fontsource/source-sans-3')!
  expect(texts[font.text]).toContain(read('dist/source-sans-license.txt'))
  const hand = parts.find((part) => part.name === 'Tabiki Hand')!
  expect(texts[hand.text]).toBe(read('LICENSE'))
  expect(readFileSync('dist/fonts/tabiki-hand.woff2')).toEqual(
    readFileSync('public/fonts/tabiki-hand.woff2'),
  )
  const app = parts.find((part) => part.name === 'Tabiki')!
  expect(texts[app.text]).toBe(read('LICENSE'))
  const viewer = parts.find((part) => part.name === 'pdfjs-dist')!
  const folder = `dist/assets/pdfjs/${viewer.version}`
  for (const file of readdirSync(folder, { recursive: true }) as string[]) {
    if (file.includes('LICENSE')) {
      expect(texts[viewer.text]).toContain(read(`${folder}/${file}`))
    }
  }
})

test('the phone notices include the database and data in the app', () => {
  const { parts, texts } = JSON.parse(
    read('build/licences/web.json'),
  ) as ReturnType<typeof noticesFor>
  const places = parts.find((part) => part.name === 'Wikidata places')!
  expect(texts[places.text]).toContain('CC0 1.0 Universal')
  for (const file of readdirSync('dist/places')) {
    expect(read('dist/places/' + file).split('\n')[0]).toBe(places.version)
  }
  const zones = parts.find((part) => part.name === 'Time zone boundaries')!
  expect(zones.version).toBe('2026f')
  expect(texts[zones.text]).toContain('OpenStreetMap contributors')
  expect(texts[zones.text]).toContain(read('scripts/licences/odbl.txt'))
  const wasm = readdirSync('dist/assets').filter((file) =>
    /^wa-sqlite-.*\.wasm$/.test(file),
  )
  expect(wasm).toHaveLength(1)
  const sqlite = parts.find((part) => part.name === 'SQLite (WebAssembly)')!
  expect(sqlite.licence).toBe('Public domain')
  const bytes = readFileSync('dist/assets/' + wasm[0])
  expect(bytes.includes(`${sqlite.version}\0`)).toBe(true)
})
