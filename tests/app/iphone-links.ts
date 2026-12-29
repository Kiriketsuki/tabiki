/** The unsigned simulator copy receives the system URL event without an Apple account. */
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  checkSwitcher,
  hasCover,
  PictureFailure,
  takeCover,
} from './iphone-link-pictures'
import { APP, PHONE, processOfApp, simctl, startPhone } from './iphone-phone'
import { Audit } from './links/audit'
import { installChat, onPhone } from './links/iphone-chat'
import { crashReport } from './links/iphone-crash'
import { TapLog } from './links/iphone-log'
import { sampleLinks } from './links/sample'
import { walk } from './links/walk'

const built = process.argv[2]
if (!built) throw new Error('Name the quiet copy of App.app.')
if (PHONE !== 'TabikiLinks')
  throw new Error('Use on-iphone.sh for the separate link phone.')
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
const home = simctl('get_app_container', PHONE, APP, 'data').trim()
const chat = installChat(root, home)
const web = join(
  simctl('get_app_container', PHONE, APP, 'app').trim(),
  'public',
)
const support = join(home, 'Library/Application Support')
const marks = join(support, 'tickets-waiting')
// The simulator drops lines from a live stream under load. Ask this separate
// phone to keep debug messages, then read its whole log once after the walk.
await onPhone(
  'spawn',
  PHONE,
  'log',
  'config',
  '--mode',
  'level:debug,persist:debug',
).then(
  () =>
    console.log('The simulator accepted the request to save debug messages.'),
  () =>
    console.log(
      '::warning::The simulator did not confirm debug logging. Only the available log can be checked.',
    ),
)
const start = Date.now()
let phase = 'the chat'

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

let visits = 0
async function recents() {
  phase = 'app switcher'
  const count = await checkSwitcher(
    join(home, 'Library'),
    () => onPhone('launch', PHONE, 'com.apple.Preferences'),
    audit,
  )
  visits++
  console.log('Checked ' + count + ' app switcher files.')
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
    async picture(name) {
      phase = name
      const path = 'app-check/' + name + '.png'
      if (name === 'links-cover') {
        let frame = 0
        await takeCover(async () => {
          const png = join(root, 'cover-' + ++frame + '.png')
          const bmp = png + '.bmp'
          await onPhone('io', PHONE, 'screenshot', png)
          copyFileSync(png, path)
          execFileSync(
            'sips',
            ['-Z', '240', '-s', 'format', 'bmp', png, '--out', bmp],
            {
              stdio: 'pipe',
              timeout: 10_000,
            },
          )
          return hasCover(readFileSync(bmp))
        })
        console.log('Pictures needed for the link cover:', frame)
      } else await onPhone('io', PHONE, 'screenshot', path)
      writeFileSync(join(web, 'seen-' + name + '.txt'), name)
    },
    recents,
  })
  // The walk leaves the app at Settings, the stopped link and the paste screen.
  phase = 'checking all three app switcher visits'
  if (visits !== 3) throw new Error()
  phase = 'one saved copy'
  checkDatabase()
  phase = 'crash report'
  await crashReport(home, audit)
} catch (error) {
  if (error instanceof PictureFailure) phase = error.step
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
  // Keep the failed exit status without a stack or the underlying system error.
  process.exitCode = 1
} finally {
  try {
    const saved = new TapLog()
    const seconds = Math.ceil((Date.now() - start) / 1000) + 5
    await audit.watch(
      'saved iPhone logs',
      'xcrun',
      [
        'simctl',
        'spawn',
        PHONE,
        'log',
        'show',
        '--last',
        seconds + 's',
        '--style',
        'compact',
        '--debug',
        '--info',
      ],
      (line) => saved.read(line),
    )()
    console.log(saved.summary(chat.count()))
    console.log('Loss notice in the saved log:', saved.lost)
    console.log('ReportCrash lines:', saved.reports)
  } catch {
    console.error('The test could not read the saved iPhone log.')
    process.exitCode = 1
  } finally {
    try {
      chat.remove()
    } catch {
      console.error('The test could not remove the chat.')
      process.exitCode = 1
    }
    try {
      await onPhone('uninstall', PHONE, APP)
    } catch {
      console.error('The test could not remove Tabiki.')
      process.exitCode = 1
    }
    audit.finish()
  }
}
