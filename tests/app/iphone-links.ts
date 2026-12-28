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
import { IphoneLog, isIphoneCrash } from './links/iphone-log'
import { sampleLinks } from './links/sample'
import { walk } from './links/walk'

const built = process.argv[2]
if (!built) throw new Error('Name the quiet copy of App.app.')
if (PHONE !== 'TabikiLinks')
  throw new Error('Use on-iphone.sh for the separate link phone.')
mkdirSync('app-check', { recursive: true })
const links = await sampleLinks()
const audit = new Audit(links.live, links.stopped)
const counts = new IphoneLog(links.live, links.stopped)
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
const web = join(
  simctl('get_app_container', PHONE, APP, 'app').trim(),
  'public',
)
const support = join(home, 'Library/Application Support')
const marks = join(support, 'tickets-waiting')
const start = Date.now()
const log = ['simctl', 'spawn', PHONE, 'log']
const stop = audit.watch(
  'the full iPhone log',
  'xcrun',
  [...log, 'stream', '--style', 'ndjson', '--level', 'debug'],
  (line) => counts.read(line, 'stream'),
)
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
  phase = 'bring the app back'
  const pid = processOfApp()
  run('launch', PHONE, APP)
  await wait(1500)
  if (!pid || processOfApp() !== pid) throw new Error()
  phase = 'crash report'
  const phone = join(home, '../../../..')
  const folders = [
    join(homedir(), 'Library/Logs/DiagnosticReports'),
    '/Library/Logs/DiagnosticReports',
    join(phone, 'Library/Logs/CrashReporter'),
    join(phone, 'Library/Logs/DiagnosticReports'),
  ]
  const reports = new Set<string>()
  const sameApp = new Set<string>()
  // Only the process of the app on this throwaway phone.
  process.kill(pid, 'SIGABRT')
  for (let tries = 0; tries < 150; tries++) {
    await wait(1000)
    for (const folder of folders) {
      if (!existsSync(folder)) continue
      for (const file of readdirSync(folder, {
        recursive: true,
        withFileTypes: true,
      })) {
        if (!file.isFile() || !/\.(ips|crash)$/.test(file.name)) continue
        const path = join(file.parentPath, file.name)
        if ((statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0) < start)
          continue
        reports.add(path)
        const report = readFileSync(path, 'utf8')
        audit.inspect('iPhone crash report', report)
        if (report.includes(APP)) sameApp.add(path)
        if (!isIphoneCrash(report, APP, pid)) continue
        console.log('Checked the crash report of the test app.')
        return
      }
    }
  }
  console.log(
    'Report folders, new reports, matching bundle:',
    folders.filter(existsSync).length,
    reports.size,
    sameApp.size,
  )
  throw new Error()
}

try {
  phase = 'control app'
  await chat.checkControl()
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
      if (name === 'links-cover') counts.openedAt = Date.now()
      writeFileSync(join(web, 'seen-' + name + '.txt'), name)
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
  console.error('The iPhone link test failed at ' + phase)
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
    await audit.watch(
      'saved iPhone logs',
      'xcrun',
      [
        ...log,
        'show',
        '--last',
        seconds + 's',
        '--style',
        'ndjson',
        '--debug',
        '--info',
      ],
      (line) => counts.read(line),
    )()
  } finally {
    try {
      chat.remove()
      run('uninstall', PHONE, APP)
    } finally {
      console.log(counts.summary())
      audit.finish()
    }
  }
}
