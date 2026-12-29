/** Tap the real Files picker in the same simulator that has the offline test app. */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { APP, PHONE, simctl } from './iphone-phone'
import { checkImport } from './picker/files'
import { installSamples } from './picker/samples'

export function chooseFiles() {
  const temp = mkdtempSync(join(tmpdir(), 'tabiki-samples-'))
  const project = installSamples(temp, APP)
  const result = join(temp, 'choices.xcresult')
  const devices = JSON.parse(simctl('list', 'devices', 'booted', '--json')) as {
    devices: Record<string, { name: string; udid: string }[]>
  }
  const current = Object.values(devices.devices)
    .flat()
    .filter((device) => device.name === PHONE)
  if (current.length !== 1)
    throw new Error('The walk needs one open Tabiki simulator.')
  try {
    execFileSync(
      'xcodebuild',
      [
        'test',
        '-project',
        join(project, 'Samples.xcodeproj'),
        '-scheme',
        'Samples',
        '-destination',
        'platform=iOS Simulator,id=' + current[0].udid,
        '-parallel-testing-enabled',
        'NO',
        '-derivedDataPath',
        join(temp, 'derived'),
        '-resultBundlePath',
        result,
        '-quiet',
      ],
      { stdio: 'inherit', timeout: 1_500_000 },
    )
  } finally {
    if (existsSync(result)) {
      execFileSync(
        'xcrun',
        [
          'xcresulttool',
          'export',
          'attachments',
          '--path',
          result,
          '--output-path',
          resolve('app-check', 'picker'),
        ],
        { stdio: 'inherit', timeout: 120_000 },
      )
    }
  }

  const data = simctl('get_app_container', PHONE, APP, 'data').trim()
  const folder = join(data, 'Library', 'Application Support')
  const db = new DatabaseSync(join(folder, 'database', 'tabiki.db'), {
    readOnly: true,
  })
  try {
    checkImport(db, (path) => readFileSync(join(folder, 'tickets', path)))
  } finally {
    db.close()
  }
  console.log(
    'OK  Files gave the iPhone all three files. Seven days, 40 stops and one whole ticket after a restart.',
  )
}
