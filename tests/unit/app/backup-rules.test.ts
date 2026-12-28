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

const database = ['database/tabiki.db', 'database/tabiki.db-journal']
const transfer = [...database, 'file/tickets']

const paths = (part: ParentNode) =>
  Array.from(part.querySelectorAll('include'), (item) =>
    ['requireFlags', 'domain', 'path']
      .map((name) => item.getAttribute(name))
      .filter(Boolean)
      .join('/'),
  ).sort()

describe('The rules for a copy of the Android app', () => {
  it('allow only the database and journal in an encrypted cloud copy', () => {
    const xml = new DOMParser().parseFromString(RULES, 'application/xml')
    const cloud = xml.querySelector('cloud-backup')!
    expect(cloud.getAttribute('disableIfNoEncryptionCapabilities')).toBe('true')
    expect(paths(cloud)).toEqual(database)
    expect(paths(xml.querySelector('device-transfer')!)).toEqual(transfer)
  })

  it('keep the same choice on Android 9 to 11', () => {
    const older = readFileSync(
      'android/app/src/main/res/xml/backup_rules_older.xml',
      'utf8',
    )
    const xml = new DOMParser().parseFromString(older, 'application/xml')
    expect(paths(xml)).toEqual([
      ...database.map((file) => `clientSideEncryption/${file}`),
      ...transfer.map((file) => `deviceToDeviceTransfer/${file}`),
    ])
  })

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
