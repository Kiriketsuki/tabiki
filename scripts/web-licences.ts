import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { mapParts, separateTerms } from './licences/bundled'

interface Package {
  name: string
  version: string
  license?: string
}

const read = (file: string) => readFileSync(file, 'utf8')
const metadata = (dir: string) =>
  JSON.parse(read(join(dir, 'package.json'))) as Package

/** Greedy up to the last node_modules, since one build can hold two versions. */
function packageDir(path: string): string | undefined {
  const pattern =
    /(?:^|\/)(node_modules\/(?:.*\/node_modules\/)?(?:@[^/]+\/)?[^/?]+)/
  return pattern.exec(path.replaceAll('\\', '/'))?.[1]
}

function terms(dir: string, { name, version }: Package): string {
  const extra = separateTerms[`${name}@${version}`]
  if (extra) return read(`scripts/licences/${extra}.txt`)
  if (name === 'murmurhash-js')
    return read(join(dir, 'README.md')).split('## License (MIT)')[1]
  const files = readdirSync(dir).filter((file) =>
    /^(?:licen[cs]e|notice|copying)(?:\..+)?$/i.test(file),
  )
  let text = files.map((file) => read(join(dir, file))).join('\n')
  if (name === 'vite')
    text = text.split('# Licenses of bundled dependencies')[0]
  if (name === 'pdfjs-dist') {
    // These files travel with the viewer. See ticket-resources in vite.config.ts.
    for (const file of [
      'cmaps/LICENSE',
      'standard_fonts/LICENSE_FOXIT',
      'standard_fonts/LICENSE_LIBERATION',
      'wasm/LICENSE_JBIG2',
      'wasm/LICENSE_OPENJPEG',
      'wasm/LICENSE_PDFJS_JBIG2',
      'wasm/LICENSE_PDFJS_OPENJPEG',
    ]) {
      text += `\n\n${file}\n\n${read(join(dir, file))}`
    }
  }
  return text
}

interface Part {
  name: string
  version: string
  licence: string
  text: number
}

/** Some map packages name one licence but include several notices. */
function label(name: string, licence: string, text: string) {
  if (name === 'pdfjs-dist') return licence + ' and other notices'
  if (
    name !== '@maplibre/maplibre-gl-style-spec' &&
    name !== '@maplibre/vt-pbf' &&
    name !== 'maplibre-gl'
  )
    return licence
  if (
    !text.includes('Neither the name') ||
    !text.includes('Permission is hereby granted')
  )
    throw new Error(`Check the map notices in ${name}.`)
  const terms = 'BSD-3-Clause and MIT'
  return name === '@maplibre/maplibre-gl-style-spec'
    ? `${licence} in package.json · ${terms} in LICENSE.txt`
    : terms
}

export function noticesFor(
  files: string[],
  wasm?: Uint8Array,
  appVersion?: string,
) {
  const parts: Part[] = []
  const texts: string[] = []
  const seen = new Set<string>()
  function notice(
    name: string,
    version: string,
    licence: string,
    text: string,
  ) {
    if (!texts.includes(text)) texts.push(text)
    parts.push({ name, version, licence, text: texts.indexOf(text) })
  }

  function add(pkg: Package, dir: string) {
    const { name, version } = pkg
    const id = `${name}@${version}`
    if (seen.has(id)) return
    seen.add(id)
    const text = terms(dir, pkg)
    // wa-sqlite has a LICENSE file, but no licence field in package.json.
    const licence =
      pkg.license ?? (text?.startsWith('MIT License') ? 'MIT' : undefined)
    if (!licence || !text?.trim()) throw new Error(`Missing licence for ${id}.`)
    notice(name, version, label(name, licence, text), text)
    if (name === '@photostructure/tz-lookup') {
      // https://github.com/photostructure/tz-lookup/releases/tag/11.8.0
      // The lookup code uses CC0. The data has its own terms.
      if (version !== '11.8.0') throw new Error('Check the time zone data.')
      notice(
        'Time zone boundaries',
        '2026f',
        'ODbL-1.0',
        '© OpenStreetMap contributors. https://www.openstreetmap.org/copyright\n' +
          'https://github.com/evansiroky/timezone-boundary-builder/releases/tag/2026f\n' +
          'The app uses the copy in https://github.com/photostructure/tz-lookup/tree/11.8.0\n\n' +
          read('scripts/licences/odbl.txt'),
      )
    }
    if (name === 'maplibre-gl') {
      for (const part of mapParts(version)) {
        const folder = `node_modules/${part.name}`
        const installed = metadata(folder)
        // These two releases of tiny-sdf have identical terms.
        const sameTerms =
          part.name === '@mapbox/tiny-sdf' &&
          part.version === '2.0.7' &&
          installed.version === '2.1.0'
        if (installed.version !== part.version && !sameTerms)
          throw new Error(`Check the licence for ${part.name} ${part.version}.`)
        add({ ...installed, ...part }, folder)
      }
    }
  }
  for (const dir of new Set(files.map(packageDir))) {
    if (dir) add(metadata(dir), dir)
  }
  if (appVersion) {
    // The font builder includes this same licence in the WOFF2 file.
    const terms = read('LICENSE')
    const source = read('fonts/tabiki-hand/build.py')
    const font = /"version": "Version ([0-9.]+)"/.exec(source)?.[1]
    if (!font || !terms.startsWith('MIT License'))
      throw new Error('Check the licence of Tabiki and its font.')
    notice('Tabiki', appVersion, 'MIT', terms)
    notice('Tabiki Hand', font, 'MIT', terms)
  }
  if (files.some((file) => file.endsWith('places.txt?raw'))) {
    // make-places.mjs puts the same version in the list and each translation.
    // https://www.wikidata.org/wiki/Wikidata:Licensing
    const version = read('src/domains/trip/places/places.txt').split('\f')[0]
    if (!/^[0-9a-f]{8}$/.test(version)) throw new Error('Check the places.')
    const cc0 = read('node_modules/@photostructure/tz-lookup/LICENSE')
    if (!cc0.startsWith('CC0 1.0 Universal')) throw new Error('Check CC0.')
    notice('Wikidata places', version, 'CC0-1.0', cc0)
  }
  if (wasm) {
    // SQLITE_SOURCE_ID in sqlite3.h from sqlite.org/2023/sqlite-amalgamation-3440000.zip
    const source =
      '17129ba1ff7f0daf37100ee82d507aef7827cf38de1866e2633096ae6ad81301'
    if (!Buffer.from(wasm).includes(source))
      throw new Error('Check the version of SQLite in wa-sqlite.')
    notice(
      'SQLite (WebAssembly)',
      '3.44.0',
      'Public domain',
      'The authors of SQLite dedicate its code and documentation to the public domain. No licence is necessary.\n\nhttps://sqlite.org/copyright.html',
    )
  }
  parts.sort((a, b) => a.name.localeCompare(b.name))
  return { parts, texts }
}

/** Only the phone copy takes the notices. The web build has no new public file. */
export function webLicences(): Plugin {
  return {
    name: 'phone-licences',
    // measures.yml builds out/measure after dist. The phone only takes dist.
    apply: (_, { command, mode }) => command === 'build' && mode !== 'measure',
    enforce: 'post',
    writeBundle(_options, bundle) {
      const files = new Set<string>()
      let wasm: Uint8Array | undefined
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') {
          for (const [id, mod] of Object.entries(output.modules)) {
            if (mod.renderedLength === 0) continue
            files.add(id)
            if (id.startsWith('\0vite/')) files.add('node_modules/vite')
          }
        } else {
          for (const path of output.originalFileNames) files.add(path)
          const name = output.fileName
          if (/\/wa-sqlite-.*\.wasm$/.test(name)) {
            if (typeof output.source === 'string' || wasm)
              throw new Error('Check the SQLite files.')
            wasm = output.source
          }
          if (name.endsWith('.css')) {
            const css = String(output.source)
            if (css.includes('tailwindcss'))
              files.add('node_modules/tailwindcss')
          }
          for (const font of ['jetbrains-mono', 'source-sans-3']) {
            if (name.includes(font) && /\.woff2?$/.test(name))
              files.add(`node_modules/@fontsource/${font}`)
          }
        }
      }
      const dir = 'build/licences'
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'modules.json'), JSON.stringify([...files]))
      const version = process.env.APP_VERSION || metadata('.').version
      const notices = noticesFor([...files], wasm, version)
      writeFileSync(join(dir, 'web.json'), JSON.stringify(notices))
    },
  }
}
