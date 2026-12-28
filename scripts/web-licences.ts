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

export function noticesFor(files: string[]) {
  const parts: Part[] = []
  const texts: string[] = []
  const seen = new Set<string>()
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
    if (!texts.includes(text)) texts.push(text)
    parts.push({ name, version, licence, text: texts.indexOf(text) })
    if (name === 'maplibre-gl') {
      for (const part of mapParts(version)) {
        const folder = `node_modules/${part.name}`
        const installed = metadata(folder)
        // These two releases of tiny-sdf have identical terms.
        const sameTerms =
          part.name === '@mapbox/tiny-sdf' && installed.version === '2.1.0'
        if (installed.version !== part.version && !sameTerms)
          throw new Error(`Check the licence for ${part.name} ${part.version}.`)
        add({ ...installed, ...part }, folder)
      }
    }
    if (name === 'vue-draggable-plus') {
      const code = read(join(dir, 'dist/vue-draggable-plus.js'))
      const sortable = /Sortable ([\d.]+)/.exec(code)?.[1]
      if (!sortable || !separateTerms[`sortablejs@${sortable}`])
        throw new Error('Check the Sortable licence.')
      add({ name: 'sortablejs', version: sortable, license: 'MIT' }, dir)
    }
  }
  for (const dir of new Set(files.map(packageDir))) {
    if (dir) add(metadata(dir), dir)
  }
  parts.sort((a, b) => a.name.localeCompare(b.name))
  return { parts, texts }
}

/** Only the phone copy takes the notices. The web build has no new public file. */
export function webLicences(): Plugin {
  return {
    name: 'phone-licences',
    apply: 'build',
    enforce: 'post',
    writeBundle(_options, bundle) {
      const files = new Set<string>()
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
      const notices = noticesFor([...files])
      writeFileSync(join(dir, 'web.json'), JSON.stringify(notices))
    },
  }
}
