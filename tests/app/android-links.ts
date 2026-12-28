/** A real VIEW intent. The disposable phone approves the debug certificate locally. */
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import {
  ACTIVITY,
  adb,
  APP,
  connect,
  currentPage,
  startFlightMode,
  stopApp,
} from './android-phone'
import { DATABASE } from './android-root'
import { takePicture } from './android-windows'
import { Audit, isAndroidCrash } from './links/audit'
import { sampleLinks } from './links/sample'
import { walk } from './links/walk'

const hosts = ['tabiki.app', 'tabiki.tetsuhiro.dev']
const view = [
  '-a',
  'android.intent.action.VIEW',
  // resolve-activity does not add MATCH_DEFAULT_ONLY as startActivity does.
  '-c',
  'android.intent.category.DEFAULT',
  '-c',
  'android.intent.category.BROWSABLE',
  '-d',
]
const links = await sampleLinks()
const audit = new Audit(links.live, links.stopped)
const phone = await connect()
const buffers = ['logcat', '-b', 'all', '-v', 'threadtime', '*:V']
const stop = audit.watch('all Android buffers', 'adb', buffers)
let page: Page | undefined
let processId = 0
let phase = 'stop the app'

async function approve() {
  // Let the verification after install finish before we set the local choice.
  await wait(20_000)
  phase = 'approve the two sites'
  adb('pm', 'set-app-links', '--package', APP, '2', 'all')
  const state = adb('pm', 'get-app-links', '--user', 'cur', APP)
  for (const host of hosts) {
    phase = 'approval for ' + host
    if (!state.includes(host + ': approved')) throw new Error()
    for (const path of ['/s', '/s/', '/settings', '/s/bad']) {
      phase = 'resolve ' + host + path
      const answer = adb(
        'cmd',
        'package',
        'resolve-activity',
        '--components',
        ...view,
        'https://' + host + path,
      )
      const share = path === '/s' || path === '/s/'
      if (share && !answer.includes(APP + '/app.tabiki.shell.LinkActivity'))
        throw new Error()
      if (!share && answer.includes(APP + '/')) throw new Error()
    }
    console.log('Android chose Tabiki only for share paths on ' + host + '.')
  }
}

function checkDatabase() {
  const query = (sql: string) =>
    adb('su', '0', 'sqlite3', DATABASE, '"' + sql + '"').trim()
  if (
    query('SELECT link_secret FROM followed_trips') !== links.live ||
    query("SELECT count(*) FROM trips WHERE id LIKE 'shared-%'") !== '1' ||
    query("SELECT count(*) FROM days WHERE trip_id LIKE 'shared-%'") !== '7'
  )
    throw new Error()
  console.log('One trip with seven days. The complete fragment arrived.')
}

async function recents() {
  phase = 'recent tasks'
  adb('input', 'keyevent', 'KEYCODE_HOME')
  await wait(800)
  const recent = adb('dumpsys', 'activity', 'recents')
  audit.inspect('recent tasks', recent)
  audit.inspect('activities', adb('dumpsys', 'activity', 'activities'))
  // Even a phone that hides addresses in dumpsys must keep only the clean task.
  if (
    !recent.includes(APP) ||
    recent.includes(APP + '/app.tabiki.shell.LinkActivity')
  )
    throw new Error()
  console.log('Checked the task and the list of open apps.')
}

async function crashReport() {
  // HOME put the app in the background. Bring back the same process before
  // asking Android for its crash, even on a phone that freezes cached apps.
  phase = 'bring the app back'
  adb('am', 'start', '-W', '-n', ACTIVITY)
  if (!processId || Number(adb('pidof', APP)) !== processId) throw new Error()
  phase = 'crash report'
  adb('am', 'crash', '--user', '0', String(processId))
  let found = false
  for (let tries = 0; tries < 30; tries++) {
    await wait(1000)
    const report = adb(
      'logcat',
      '-d',
      '-b',
      'crash',
      '-v',
      'raw',
      '--pid=' + processId,
      '*:V',
    )
    audit.inspect('Android crash report', report)
    found = isAndroidCrash(report, APP, processId)
    if (found) break
  }
  if (!found) throw new Error()
  console.log(
    'Checked the crash report of the test app in the Android crash buffer.',
  )
  // Some devices also keep a separate copy in the system DropBox.
  await wait(3000)
  const copy = adb('su', '0', 'dumpsys', 'dropbox', '--print', 'data_app_crash')
  audit.inspect('Android DropBox', copy)
  console.log(
    copy.includes(APP)
      ? 'Checked the saved crash report too.'
      : 'Android kept no separate crash report for this app.',
  )
}

try {
  stopApp()
  await approve()
  phase = 'flight mode'
  await startFlightMode()
  await walk(links, {
    async tap(url) {
      phase = 'VIEW intent'
      // The command line of adb never holds the fragment.
      execFileSync('adb', ['shell', '-T', 'sh'], {
        input: 'am start -W ' + view.join(' ') + " '" + url + "'\n",
        timeout: 120_000,
        stdio: 'pipe',
      })
      if (!page) {
        phase = 'cold start'
        page = await currentPage(phone)
        processId = Number(adb('pidof', APP))
        await page.locator('#app').waitFor({ state: 'attached' })
        await page.evaluate(links.page)
      }
    },
    async steps() {
      return page!.evaluate(
        () => (window as Window & { linkSteps?: string[] }).linkSteps ?? [],
      )
    },
    async picture(name) {
      phase = name
      audit.inspect(
        'page and history',
        await page!.evaluate(() =>
          JSON.stringify([
            location.href,
            history.state,
            document.body.innerText,
          ]),
        ),
      )
      await takePicture(phone, 'app-check/' + name + '.png')
      await page!.evaluate((seen) => {
        const page = window as Window & { linkPictures?: string[] }
        page.linkPictures!.push(seen)
      }, name)
    },
    recents,
  })
  phase = 'one saved copy'
  checkDatabase()
  await phone.close()
  await crashReport()
} catch {
  throw new Error('The Android link test failed at ' + phase)
} finally {
  try {
    await stop(true)
    await audit.watch('saved Android buffers', 'adb', [
      ...buffers.slice(0, -1),
      '-d',
      '*:V',
    ])()
  } finally {
    await phone.close()
    audit.finish()
  }
}
