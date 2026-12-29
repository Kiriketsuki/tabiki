import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { APP, PHONE } from '../iphone-phone'
import type { Audit } from './audit'
import { onPhone } from './iphone-chat'
import { crashProof, isIphoneCrash } from './iphone-log'

async function processId() {
  const { stdout } = await onPhone('spawn', PHONE, 'launchctl', 'list')
  const row = stdout
    .split('\n')
    .find((line) => line.includes('UIKitApplication:' + APP + '['))
  return Number(/^\d+/.exec(row ?? '')?.[0] ?? 0)
}

/** Compare the application with our own disposable process on this runner. */
export async function crashReport(home: string, audit: Audit) {
  const pid = await processId()
  await onPhone('launch', PHONE, APP)
  await wait(1500)
  if (!pid || (await processId()) !== pid) throw new Error()
  const data = join(home, '../../../..')
  const folders = [
    join(homedir(), 'Library/Logs/DiagnosticReports'),
    '/Library/Logs/DiagnosticReports',
    join(homedir(), 'Library/Logs/CoreSimulator', basename(dirname(data))),
    join(data, 'Library/Logs/CrashReporter'),
    join(data, 'Library/Logs/DiagnosticReports'),
  ]
  const service = 'gui/' + process.getuid?.() + '/com.apple.ReportCrash'
  const available = await promisify(execFile)('launchctl', [
    'print',
    service,
  ]).then(
    () => true,
    () => false,
  )
  console.log('The Mac lists ReportCrash:', available)
  const since = Date.now() - 1000
  const control = spawn('/bin/sleep', ['300'], { stdio: 'ignore' })
  await once(control, 'spawn')
  const closed = once(control, 'close')
  await wait(500)
  if (!control.kill('SIGABRT')) throw new Error()
  process.kill(pid, 'SIGABRT')
  await closed
  if (control.signalCode !== 'SIGABRT') throw new Error()
  const reports = new Set<string>()
  let app = false
  let candidate = false
  let probe = false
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
        if ((statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0) < since)
          continue
        reports.add(path)
        const report = readFileSync(path, 'utf8')
        audit.inspect('iPhone crash report', report)
        probe ||= /^sleep[-_]/.test(file.name)
        candidate ||=
          /^(App|Links|Tabiki.*)[-_]/.test(file.name) || report.includes(APP)
        app ||= isIphoneCrash(report, APP, pid)
      }
    }
    if (app && probe) break
  }
  if ((await processId()) === pid) throw new Error()
  console.log(
    'New reports, control, candidate, matching app:',
    reports.size,
    probe,
    candidate,
    app,
  )
  const result = crashProof(app, probe, candidate)
  if (result === 'checked')
    console.log('Checked the crash report of the test app.')
  else if (result === 'host-only')
    console.log(
      '::warning::Only the Mac control left a crash file. The iPhone app report remains untested.',
    )
  else
    console.log(
      '::warning::Neither process left a crash file. The iPhone app report remains untested.',
    )
}
