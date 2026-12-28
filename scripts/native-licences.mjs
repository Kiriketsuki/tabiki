/** Gradle passes the runtime packages. Capacitor writes the Swift package list. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

const read = (file) => readFileSync(file, 'utf8')
const parts = []
const texts = []

function add(name, version, licence, terms) {
  if (!name || !version || !licence || !terms.trim())
    throw new Error('Missing licence or version for ' + name)
  if (!texts.includes(terms)) texts.push(terms)
  parts.push({ name, version, licence, text: texts.indexOf(terms) })
}

function androidNotices(folder) {
  const dir = join(folder, 'capacitor/src/main/java/com/getcapacitor')
  const notice = (file) => {
    const source = read(join(dir, file))
    const header = /^(?:\/\*[\s\S]*?\*\/|(?:\/\/.*\r?\n)+)/.exec(source)?.[0]
    if (!header?.includes('Copyright')) throw new Error('Check ' + file)
    const text = header.replace(/^[ \t]*(?:\/\*+|\/\/|\*\/?) ?/gm, '')
    return file + '\n' + text.trim()
  }
  return [
    notice('FileUtils.java'),
    notice('AndroidProtocolHandler.java'),
    // https://chromium.googlesource.com/chromium/src/+/refs/tags/23.0.1271.97/LICENSE
    read('scripts/licences/chromium.txt'),
    notice('UriMatcher.java'),
    notice('WebViewLocalServer.java'),
    read('node_modules/pdfjs-dist/LICENSE'),
  ].join('\n\n')
}

function npm(folder) {
  const pkg = JSON.parse(read(join(folder, 'package.json')))
  const terms = read(join(folder, 'LICENSE'))
  if (pkg.name === '@capacitor/android') {
    add(
      pkg.name,
      pkg.version,
      pkg.license + ', Apache-2.0, BSD-3-Clause',
      terms + '\n' + androidNotices(folder),
    )
  } else add(pkg.name, pkg.version, pkg.license, terms)
}

function save(path) {
  if (!parts.length) throw new Error('No native packages in the app.')
  parts.sort((a, b) => a.name.localeCompare(b.name))
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ parts, texts }))
}

function ios() {
  const folder = 'ios/App/CapApp-SPM'
  const file = read(join(folder, 'Package.swift'))
  for (const entry of file.matchAll(/\.package\(([^)]+)\)/g)) {
    const path = /path: "([^"]+)"/.exec(entry[1])?.[1]
    if (!path) throw new Error('Check the new Swift package ' + entry[1])
    // The first copy runs before Capacitor creates this link.
    npm(
      path === 'symlinks/capacitor-ios'
        ? 'node_modules/@capacitor/ios'
        : resolve(folder, path),
    )
  }
  save('ios/App/App/public/native-licences.json')
}

// Review a new group before it can join the build. The test also checks the
// versions in the app against the dependency report from Gradle.
function apache(group, name) {
  return (
    group.startsWith('androidx.') ||
    group === 'org.jetbrains.kotlin' ||
    group === 'org.jetbrains.kotlinx' ||
    (group === 'org.jetbrains' && name === 'annotations') ||
    (group === 'org.jspecify' && name === 'jspecify') ||
    (group === 'com.google.guava' && name === 'listenablefuture')
  )
}

function android(output, packages) {
  // The same Apache 2.0 text comes with AndroidX. The test compares both copies.
  const terms = read('node_modules/pdfjs-dist/LICENSE')
  for (const id of packages) {
    if (isAbsolute(id)) {
      npm(id)
      continue
    }
    const [group, name, version] = id.split(':')
    if (!apache(group, name)) throw new Error('Check the licence for ' + id)
    // AndroidX can give the same code two names. For example, lifecycle-viewmodel
    // points to lifecycle-viewmodel-android in its Gradle module file.
    const androidName = `${group}:${name}-android:${version}`
    if (group.startsWith('androidx.') && packages.includes(androidName)) {
      continue
    }
    add(group + ':' + name, version, 'Apache-2.0', terms)
  }
  // The test reads the SQLite source ID in each libsqliteJni.so in the app.
  add(
    'SQLite',
    '3.50.1',
    'Public domain',
    'The authors of SQLite dedicate its code and documentation to the public domain. No licence is necessary.\n\nhttps://sqlite.org/copyright.html',
  )
  save(output)
}

const [output, ...packages] = process.argv.slice(2)
if (output) android(output, packages)
else if (process.env.CAPACITOR_PLATFORM_NAME === 'ios') ios()
