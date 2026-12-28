import { equal, ok } from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Include lazy routes, the offline worker and files outside the main chunk. */
export function checkBuild(folder: string, measured: boolean) {
  for (const page of ['index.html', 'sw.js'])
    ok(existsSync(join(folder, page)), page)
  const markers = [
    'opentelemetry',
    '127.0.0.1',
    '/v1/traces',
    'tabiki-test',
    'traceparent',
    'database.open',
    'map.ready',
    'flight.ready',
    'page.missing',
  ]
  const found = new Set<string>()
  for (const entry of readdirSync(folder, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    const bytes = readFileSync(path, 'latin1').toLowerCase()
    for (const marker of markers) {
      if (bytes.includes(marker)) {
        equal(measured, true, `Unexpected ${marker} in ${path}`)
        found.add(marker)
      }
    }
  }
  if (measured) for (const marker of markers) ok(found.has(marker), marker)
}
