import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const RULES = readFileSync(
  'android/app/src/main/res/xml/backup_rules.xml',
  'utf8',
)
/** All places of an app that Android can copy. */
const PLACES = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref',
]

const partOf = (name: string): string =>
  new RegExp(`<${name}[ >][^]*?</${name}>`).exec(RULES)?.[0] ?? ''

describe('The rules for a copy of the Android app', () => {
  it('have a part for each way, because Android copies all without one', () => {
    for (const way of ['cloud-backup', 'device-transfer'])
      expect(partOf(way)).toContain('<include ')
    expect(partOf('cross-platform-transfer')).toContain('platform="ios"')
  })

  it('allow nothing in a move to an iPhone', () => {
    const part = partOf('cross-platform-transfer')
    expect(part).not.toContain('<include ')
    expect(part).not.toContain('<platform-specific-params')
    for (const place of PLACES)
      expect(part).toContain(`<exclude domain="${place}" />`)
  })
})
