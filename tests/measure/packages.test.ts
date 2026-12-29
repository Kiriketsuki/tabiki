import { deepEqual, equal, match, ok, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { builtPaths, lockedParts, packageLine } from './extra/packages.ts'
import { extraLines } from './numbers.ts'

const packages = builtPaths(
  [
    'C:\\app\\node_modules\\vue\\index.js',
    '/app/node_modules/@fontsource/source-sans-3',
    '/app/node_modules/pdf/node_modules/viewer/worker.js?url',
    'node_modules/map/node_modules/viewer/index.js',
    'node_modules/wa-sqlite/file.wasm?url',
  ],
  'self["workbox:core:7.4.0"]',
  "new File('../node_modules/@capacitor/android/capacitor')",
  'path: "symlinks/capacitor-ios"\npath: "../../../node_modules/@capacitor/app"',
  (name: string) =>
    '/app/node_modules/workbox-build/node_modules/' + name + '/index.js',
)

const clean = { auditReportVersion: 2, vulnerabilities: {} }
const tools = {
  ...clean,
  vulnerabilities: {
    viewer: { severity: 'critical', nodes: ['node_modules/viewer'] },
    pdf: { severity: 'high', nodes: ['node_modules/pdf'] },
    'workbox-build': {
      severity: 'high',
      nodes: ['node_modules/workbox-build'],
    },
    'workbox-core': { severity: 'high', nodes: ['node_modules/workbox-core'] },
    'wa-sqlite': { severity: 'low', nodes: ['node_modules/wa-sqlite'] },
  },
}
const mixed = {
  ...clean,
  vulnerabilities: {
    ...tools.vulnerabilities,
    vue: { severity: 'moderate', nodes: ['node_modules/vue'] },
  },
}
const unavailable = { error: { code: 'E503', message: 'private details' } }

void test('a different version or a second tool copy cannot stand for a map part', () => {
  const name = '@mapbox/unitbezier'
  const path = 'node_modules/' + name
  const parts = [{ name, version: '0.0.1' }]
  const lock = {
    [path]: { version: '0.0.2' },
    ['node_modules/tool/' + path]: { version: '0.0.1' },
  }
  deepEqual(lockedParts(parts, lock), [])
  lock[path].version = '0.0.1'
  deepEqual(lockedParts(parts, lock), [path])
})

void test('a clean report gives a real zero with an absolute limit', () => {
  equal(
    packageLine(packages, 0, JSON.stringify(clean)),
    '{"name":"packages.known","value":0,"unit":"faults","limit":0}',
  )
})

void test('only Vue counts when the other copies belong to tools', () => {
  const line = packageLine(packages, 1, JSON.stringify(mixed))
  equal(line, '{"name":"packages.known","value":1,"unit":"faults","limit":0}')
  equal(
    packageLine(packages, 1, JSON.stringify(tools)),
    packageLine(packages, 0, JSON.stringify(clean)),
  )
})

void test('match the full path and count each package once across the two shells and the web', () => {
  const paths = [
    '@capacitor/android',
    '@capacitor/ios',
    '@capacitor/app',
    '@fontsource/source-sans-3',
    'workbox-build/node_modules/workbox-core',
    'wa-sqlite',
  ]
  const vulnerabilities: Record<string, { severity: string; nodes: string[] }> =
    {}
  for (const path of paths) {
    const name = path.split('node_modules/').at(-1)!
    vulnerabilities[name] = {
      severity: 'high',
      nodes: ['node_modules/' + path],
    }
  }
  vulnerabilities.viewer = {
    severity: 'critical',
    nodes: [
      'node_modules/pdf/node_modules/viewer',
      'node_modules/map/node_modules/viewer',
    ],
  }
  const report = { ...clean, vulnerabilities }
  const line = packageLine(packages, 1, JSON.stringify(report))
  equal(extraLines('packages.ts', line)[0].value, paths.length + 1)
  ok(!packages.has('node_modules/@capacitor/cli'))
})

void test('an unavailable registry leaves a blank and a warning, never a zero', () => {
  const warnings: string[] = []
  const missing = packageLine(
    packages,
    1,
    JSON.stringify(unavailable),
    (reason) => warnings.push(reason),
  )
  equal(missing, '')
  deepEqual(extraLines('packages.ts', missing), [])
  equal(warnings.length, 1)
  match(warnings[0], /registry/)
  ok(!warnings[0].includes('private details'))
  const offline = {
    name: 'offline.bytes',
    value: 123,
    unit: 'bytes',
    limit: null,
  }
  deepEqual(extraLines('offline.ts', JSON.stringify(offline)), [offline])
  throws(() => extraLines('offline.ts', ''))
  throws(() => extraLines('packages.ts', 'bad line'))
})

void test('a timeout or an incomplete report cannot give an all clear', () => {
  const warnings: string[] = []
  const warn = (reason: string) => warnings.push(reason)
  equal(packageLine(packages, null, '', warn), '')
  equal(packageLine(packages, 1, 'not JSON', warn), '')
  equal(packageLine(packages, 0, '{}', warn), '')
  equal(warnings.length, 3)
})
