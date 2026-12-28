/** The unsigned simulator copy receives the system URL event without an Apple account. */
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { APP, PHONE, processOfApp, simctl, startPhone } from './iphone-phone'
import { Audit } from './links/audit'
import { installChat } from './links/iphone-chat'
import { sampleLinks } from './links/sample'
import { walk } from './links/walk'

const built = process.argv[2]
if (!built) throw new Error('Name the quiet copy of App.app.')
mkdirSync('app-check', { recursive: true })
const links = await sampleLinks()
const audit = new Audit(links.live, links.stopped)
const root = mkdtempSync(join(tmpdir(), 'tabiki-links-'))
const copy = join(root, 'Links.app')
cpSync(built, copy, { recursive: true })
execFileSync('plutil', [
  '-insert',
  'CFBundleURLTypes',
  '-json',
  JSON.stringify([
    { CFBundleURLSchemes: ['tabiki-check'], CFBundleURLName: APP },
  ]),
  join(copy, 'Info.plist'),
])
const page = join(copy, 'public', 'index.html')
// Even if the test page fails to load, the WebView cannot contact a server.
const html = readFileSync(page, 'utf8').replace(
  /connect-src [^;"]+/g,
  "connect-src 'self'",
)
if (
  !html.includes("connect-src 'self'") ||
  html.includes('firestore.googleapis.com')
)
  throw new Error('The page needs a local connection rule.')
// The first mark calls the native file plugin. Wait for the document as
// the other walks do. The local connection rule applies from the start.
if (!html.includes('</body>')) throw new Error('The page has no body.')
writeFileSync(
  page,
  html.replace('</body>', '<script src="/links.js" defer></script></body>'),
)
writeFileSync(join(copy, 'public', 'links.js'), links.page)

await startPhone()
simctl('install', PHONE, copy)
const chat = installChat(root)
const home = simctl('get_app_container', PHONE, APP, 'data').trim()
const support = join(home, 'Library/Application Support')
const marks = join(support, 'tickets-waiting')
const start = Date.now()
const log = ['simctl', 'spawn', PHONE, 'log']
const stop = audit.watch('the full iPhone log', 'xcrun', [
  ...log,
  'stream',
  '--style',
  'compact',
  '--level',
  'debug',
])
let phase = 'the chat'

// A command error may quote its arguments. Do not print them or save a diagnostic log.
const run = (...args: string[]) =>
  execFileSync('xcrun', ['simctl', ...args], {
    timeout: 180_000,
    stdio: 'pipe',
  })

function checkDatabase() {
  const db = new DatabaseSync(join(support, 'database/tabiki.db'), {
    readOnly: true,
  })
  try {
    const followed = db.prepare('SELECT link_secret FROM followed_trips').all()
    const count = (table: string, id: string) =>
      db
        .prepare(
          'SELECT count(*) AS n FROM ' +
            table +
            ' WHERE ' +
            id +
            " LIKE 'shared-%'",
        )
        .get()?.['n']
    if (
      followed.length !== 1 ||
      followed[0]['link_secret'] !== links.live ||
      count('trips', 'id') !== 1 ||
      count('days', 'trip_id') !== 7
    )
      throw new Error()
  } finally {
    db.close()
  }
  console.log('One trip with seven days. The complete fragment arrived.')
}

let switcherFiles = 0
async function recents() {
  phase = 'app switcher'
  run('launch', PHONE, 'com.apple.Preferences')
  await wait(2000)
  let count = 0
  for (const name of ['SplashBoard', 'Saved Application State']) {
    const root = join(home, 'Library', name)
    if (!existsSync(root)) continue
    for (const file of readdirSync(root, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!file.isFile()) continue
      audit.inspect(
        'app switcher',
        readFileSync(join(file.parentPath, file.name)),
      )
      count++
    }
  }
  switcherFiles += count
  console.log('Checked ' + count + ' app switcher files.')
}

async function crashReport() {
  phase = 'crash report'
  run('launch', PHONE, APP)
  await wait(1500)
  const pid = processOfApp()
  if (!pid) throw new Error()
  // Only the process of the app on this throwaway phone.
  process.kill(pid, 'SIGABRT')
  const root = join(homedir(), 'Library/Logs/DiagnosticReports')
  for (let tries = 0; tries < 60; tries++) {
    await wait(1000)
    if (!existsSync(root)) continue
    for (const file of readdirSync(root)) {
      if (!/^(App|Tabiki.*)-.*\.(ips|crash)$/.test(file)) continue
      const path = join(root, file)
      if (statSync(path).mtimeMs < start) continue
      const report = readFileSync(path, 'utf8')
      if (!report.includes(APP) || !report.includes(String(pid))) continue
      audit.inspect('iPhone crash report', report)
      console.log('Checked the crash report of the test app.')
      return
    }
  }
  throw new Error()
}

try {
  await walk(links, {
    async tap(url) {
      phase = 'the chat'
      await chat.tap(url)
      phase = 'the system URL event'
    },
    steps() {
      if (chat.failed()) throw new Error()
      const files = existsSync(marks) ? readdirSync(marks) : []
      return Promise.resolve(
        files
          .filter((file) => file.startsWith('link-'))
          .map((file) => file.slice(5)),
      )
    },
    picture(name) {
      phase = name
      run('io', PHONE, 'screenshot', 'app-check/' + name + '.png')
      return Promise.resolve()
    },
    recents,
  })
  phase = 'one saved copy'
  checkDatabase()
  await crashReport()
  phase = 'app switcher'
  if (!switcherFiles) throw new Error()
} catch {
  console.error(
    'The chat got an answer from iOS:',
    chat.opened() || chat.failed(),
  )
  console.error('iOS accepted the link:', chat.opened())
  console.error('Tabiki runs:', processOfApp() > 0)
  console.error('The bridge started:', existsSync(join(support, 'this-phone')))
  console.error(
    'The page opened its database:',
    existsSync(join(support, 'database/tabiki.db')),
  )
  throw new Error('The iPhone link test failed at ' + phase)
} finally {
  try {
    await stop(true)
    const seconds = Math.ceil((Date.now() - start) / 1000) + 5
    await audit.watch('saved iPhone logs', 'xcrun', [
      ...log,
      'show',
      '--last',
      seconds + 's',
      '--style',
      'compact',
      '--debug',
      '--info',
    ])()
  } finally {
    try {
      chat.remove()
      run('uninstall', PHONE, APP)
    } finally {
      audit.finish()
    }
  }
}
