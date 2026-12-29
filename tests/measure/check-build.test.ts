import { test } from 'node:test'
import { equal, match, ok, throws } from 'node:assert/strict'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { faultNames } from '../../src/shared/report-log.ts'
import { checkBuild } from './check-build.ts'
import { packageLine, readBuiltPaths } from './extra/packages.ts'
import { readExtra } from './numbers.ts'

void test('the package count covers the normal build, its worker and both shells', () => {
  const paths = readBuiltPaths()
  for (const name of [
    'wa-sqlite',
    '@fontsource/jetbrains-mono',
    '@fontsource/source-sans-3',
    'workbox-core',
    'workbox-precaching',
    'workbox-routing',
    'workbox-strategies',
    '@capacitor/android',
    '@capacitor/ios',
    '@capacitor/app',
    '@capacitor/core',
  ])
    ok(paths.has('node_modules/' + name), name)
  for (const name of ['workbox-build', '@capacitor/cli', 'vitest'])
    ok(!paths.has('node_modules/' + name), name)
})

function checkLocations(folder: string) {
  const page = readFileSync(folder + '/index.html', 'utf8')
  // Vite drops the two calls for sharing when the build has no group server.
  const hasSharing = readdirSync(folder + '/assets')
    .filter((name) => name.endsWith('.js'))
    .some((name) =>
      /\bfault:share(?:Open)?\b/.test(
        readFileSync(folder + '/assets/' + name, 'utf8'),
      ),
    )
  for (const code of Object.keys(faultNames)) {
    const tag = new RegExp(
      `name="tabiki-fault-${code}" content="([\\w.-]+):(\\d+)"`,
      'g',
    )
    const entries = [...page.matchAll(tag)]
    if (!hasSharing && (code === 'share' || code === 'shareOpen')) {
      equal(entries.length, 0, code)
      continue
    }
    equal(entries.length, 1, code)
    const [, file, line] = entries[0]
    match(file, /^[\w.-]+\.js$/)
    const lines = readFileSync(folder + '/assets/' + file, 'utf8').split('\n')
    ok(
      new RegExp(`\\bfault:${code}\\b`).test(lines[Number(line) - 1]),
      `The place of ${code} must be ${file} line ${line}`,
    )
  }
}

void test('each fault points to its line in the finished normal build', () => {
  checkLocations('dist')
})

void test('each fault points to its line in the finished test build', () => {
  checkLocations('out/measure')
})

void test('the whole normal build excludes traces, including lazy chunks and the worker', () => {
  checkBuild('dist', false)
})

void test('the normal build counts a package inside MapLibre', () => {
  const report = {
    auditReportVersion: 2,
    vulnerabilities: {
      '@mapbox/unitbezier': {
        severity: 'moderate',
        nodes: ['node_modules/@mapbox/unitbezier'],
      },
    },
  }
  const line = packageLine(readBuiltPaths(), 1, JSON.stringify(report))
  equal(readExtra(line).value, 1)
})

void test('the same check can find the exporter in the test build', () => {
  checkBuild('out/measure', true)
})

void test('without the exporter a normal build fails the test build check', () => {
  throws(() => checkBuild('dist', true), /opentelemetry/)
})

void test('the offline worker alone can break the privacy promise', () => {
  const folder = 'out/check-worker'
  mkdirSync(folder, { recursive: true })
  writeFileSync(folder + '/index.html', '')
  for (const text of ['127.0.0.1', 'OpenTelemetry', 'traceparent']) {
    writeFileSync(folder + '/sw.js', text)
    throws(() => checkBuild(folder, false), /sw\.js/)
  }
})
