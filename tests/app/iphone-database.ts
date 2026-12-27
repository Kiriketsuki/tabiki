/**
 * Tests the database of the trips on the virtual iPhone of `iphone.ts`:
 * npx tsx tests/app/iphone-database.ts <folder of App.app>
 */
import { cpSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { bundlePage } from './database/bundle'
import { testDatabase } from './database/kill-test'
import { APP, launch, PHONE, simctl } from './iphone-phone'

const PAGE = `<!doctype html>
<meta charset="UTF-8" />
<title>Database of the phone</title>
<script src="/page.js"></script>
`
const HALF_SAVE = 'Library/Application Support/database/tabiki.db-journal'
const [built] = process.argv.slice(2)
if (!built) throw new Error('Name the folder of the built App.app.')

// The same shell, with the test page in the place of Tabiki.
const probe = join('app-check', 'Database.app')
cpSync(built, probe, { recursive: true })
rmSync(join(probe, 'public'), { recursive: true })
mkdirSync(join(probe, 'public'))
writeFileSync(join(probe, 'public', 'index.html'), PAGE)
writeFileSync(join(probe, 'public', 'page.js'), await bundlePage())
simctl('uninstall', PHONE, APP)
simctl('install', PHONE, probe)
const home = simctl('get_app_container', PHONE, APP, 'data').trim()

let app = 0

function start(onLine: (line: string) => void): Promise<void> {
  const log = createInterface({ input: launch().stdout })
  return new Promise((resolve) => {
    log.on('line', (line) => {
      // The first line holds the name of the app and the number of its process.
      const [, id] = /^\S+: (\d+)\s*$/.exec(line) ?? []
      if (id) {
        app = Number(id)
        resolve()
      }
      onLine(line)
    })
  })
}

function hasHalfSave(): boolean {
  const file = statSync(join(home, HALF_SAVE), { throwIfNoEntry: false })
  return (file?.size ?? 0) > 0
}

/** A virtual iPhone is a program of the Mac, so this ends it without a warning. */
function killApp(): Promise<void> {
  process.kill(app, 'SIGKILL')
  return Promise.resolve()
}

function switchOff(): Promise<void> {
  simctl('shutdown', PHONE)
  simctl('bootstatus', PHONE, '-b')
  return Promise.resolve()
}

await testDatabase({ start, hasHalfSave }, [
  { name: 'Kill the app', times: 20, run: killApp },
  { name: 'Switch the phone off', times: 2, run: switchOff },
])
// The script ends only when the reader of the log ends.
await killApp()
