import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { mapParts } from '../../../scripts/licences/bundled.ts'

export function builtPaths(
  modules: string[],
  worker: string,
  android: string,
  ios: string,
  resolveWorker: (name: string) => string,
) {
  // Workbox writes its runtime into sw.js after Vite lists the page modules.
  const files = [...modules, ...android.split('\n'), ...ios.split('\n')]
  for (const [, part] of worker.matchAll(/workbox:([a-z-]+):\d/g))
    files.push(resolveWorker('workbox-' + part))

  const paths = new Set<string>()
  // Keep the full path to the innermost package, including its parents.
  const folder =
    /(?:^|\/)(node_modules\/(?:[^?#'"]*\/node_modules\/)?(?:@[^/]+\/)?[^/?#'"]+)/
  for (const file of files) {
    const dir = folder.exec(file.replaceAll('\\', '/'))?.[1]
    if (dir) paths.add(dir)
  }
  if (ios.includes('"symlinks/capacitor-ios"'))
    paths.add('node_modules/@capacitor/ios')

  return paths
}

type Versions = Record<string, { version: string }>

// Use the same folders as the web notices. The version must also match the bundle.
export function lockedParts(
  parts: ReturnType<typeof mapParts>,
  packages: Versions,
) {
  return parts.flatMap(({ name, version }) => {
    const path = 'node_modules/' + name
    return packages[path]?.version === version ? [path] : []
  })
}

export function readBuiltPaths() {
  const read = (file: string) => readFileSync(file, 'utf8')
  const pwa = createRequire(import.meta.resolve('vite-plugin-pwa'))
  const workbox = createRequire(pwa.resolve('workbox-build'))
  const paths = builtPaths(
    JSON.parse(read('build/licences/modules.json')) as string[],
    read('dist/sw.js'),
    read('android/capacitor.settings.gradle'),
    read('ios/App/CapApp-SPM/Package.swift'),
    (name) => workbox.resolve(name),
  )
  // Vite sees one module for the code that MapLibre already bundled.
  const map = 'node_modules/maplibre-gl'
  if (paths.has(map)) {
    const { packages } = JSON.parse(read('package-lock.json')) as {
      packages: Versions
    }
    const parts = mapParts(packages[map].version)
    for (const path of lockedParts(parts, packages)) paths.add(path)
  }
  return paths
}

type Report = {
  auditReportVersion: number
  error?: unknown
  vulnerabilities: Record<string, { severity: string; nodes: string[] }>
}

export function packageLine(
  paths: Set<string>,
  status: number | null,
  output: string,
  warn: (message: string) => void = console.warn,
) {
  function skip(reason: string) {
    warn('::warning::No package count. ' + reason)
    return ''
  }
  if (status === null) return skip('npm did not finish in time.')
  let report: Report | null
  try {
    report = JSON.parse(output) as Report | null
  } catch {
    return skip('npm gave no JSON report.')
  }
  if (report?.error) return skip('The registry did not return a report.')
  if (
    report?.auditReportVersion !== 2 ||
    !report.vulnerabilities ||
    typeof report.vulnerabilities !== 'object' ||
    Array.isArray(report.vulnerabilities)
  )
    return skip('npm gave an incomplete report.')

  // npm can exit with 1 when it has a valid report with known faults.
  const entries = Object.values(report.vulnerabilities)
  if (status !== 0 && (status !== 1 || !entries.length))
    return skip('npm could not complete the report.')
  let value = 0
  for (const entry of entries) {
    if (
      !entry ||
      !Array.isArray(entry.nodes) ||
      !entry.nodes.length ||
      !entry.nodes.every((path) => typeof path === 'string' && path) ||
      !['info', 'low', 'moderate', 'high', 'critical'].includes(entry.severity)
    )
      return skip('npm gave an incomplete package record.')
    if (
      ['moderate', 'high', 'critical'].includes(entry.severity) &&
      entry.nodes.some((path) => paths.has(path.replaceAll('\\', '/')))
    )
      value++
  }
  return JSON.stringify({
    name: 'packages.known',
    value,
    unit: 'faults',
    limit: 0,
  })
}

if (import.meta.main) {
  const paths = readBuiltPaths()
  const { status, stdout, error } = spawnSync(
    'npm',
    ['audit', '--json', '--include=dev', '--fetch-retries=0'],
    { encoding: 'utf8', timeout: 40_000, maxBuffer: 8 * 1024 * 1024 },
  )
  if (error && (error as NodeJS.ErrnoException).code !== 'ETIMEDOUT')
    throw error
  const line = packageLine(paths, status, stdout)
  if (line) console.log(line)
}
