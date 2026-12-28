/** A real VIEW intent. The disposable phone approves the debug certificate locally. */
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import { adb, APP, connect, currentPage, stopApp } from './android-phone'
import { DATABASE } from './android-root'
import { Audit } from './links/audit'
import { sampleLinks } from './links/sample'
import { walk } from './links/walk'

const hosts = ['tabiki.app', 'tabiki.tetsuhiro.dev']
const view = [
  '-a',
  'android.intent.action.VIEW',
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
let phase = 'app links'

function approve() {
  adb('pm', 'set-app-links', '--package', APP, '2', ...hosts)
  for (const host of hosts) {
    for (const path of ['/s', '/s/', '/settings', '/s/bad']) {
      const answer = adb(
        'cmd',
        'package',
        'resolve-activity',
        '--brief',
        ...view,
        'https://' + host + path,
      )
      const opens = answer.includes(APP + '/app.tabiki.shell.LinkActivity')
      if (opens !== (path === '/s' || path === '/s/')) throw new Error()
    }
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
  if (!recent.includes(APP)) throw new Error()
  audit.inspect('recent tasks', recent)
  audit.inspect('activities', adb('dumpsys', 'activity', 'activities'))
  console.log('Checked the task and the list of open apps.')
}

async function crashReport() {
  phase = 'crash report'
  adb('am', 'crash', APP)
  for (let tries = 0; tries < 30; tries++) {
    await wait(1000)
    const report = adb('dumpsys', 'dropbox', '--print', 'data_app_crash')
    if (report.includes(APP)) {
      audit.inspect('Android crash report', report)
      console.log('Checked the crash report of the test app.')
      return
    }
  }
  throw new Error()
}

try {
  stopApp()
  approve()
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
        await page.locator('.open-link').waitFor()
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
      await phone.screenshot({ path: 'app-check/' + name + '.png' })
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
    audit.finish()
    await phone.close()
  }
}
