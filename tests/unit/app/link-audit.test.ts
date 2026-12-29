// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Audit, hasLinkActivity, isAndroidCrash } from '@test/app/links/audit'
import {
  isIphoneCrash,
  TapLog,
  testSignal,
  crashProof,
} from '@test/app/links/iphone-log'

const value = 'a'.repeat(16) + 'b'.repeat(11) + 'c'.repeat(16)

describe('The check of the phone logs', () => {
  it('recognises the exact link activity in the resolver and recent tasks', () => {
    const store = 'app.tabiki'
    const test = 'app.tabiki.test'
    const full = '/app.tabiki.shell.LinkActivity'
    const short = '/.shell.LinkActivity'
    for (const name of [store + short, store + full, test + full]) {
      const app = name.split('/')[0]
      expect(hasLinkActivity(name + '\r\n', app)).toBe(true)
      expect(hasLinkActivity('Intent { cmp=' + name + ' }', app)).toBe(true)
      expect(hasLinkActivity(name, app === store ? test : store)).toBe(false)
      expect(hasLinkActivity('other.' + name, app)).toBe(false)
      expect(hasLinkActivity(name + 'Other', app)).toBe(false)
    }
    expect(hasLinkActivity(test + short, test)).toBe(false)
    expect(hasLinkActivity(store + '/.shell.MainActivity', store)).toBe(false)
  })

  it('accepts only the iPhone crash with this app, process and threads', () => {
    const app = 'app.tabiki.test'
    const details = {
      pid: 456,
      threads: [{ triggered: true }],
      bundleInfo: { CFBundleIdentifier: app },
    }
    const header = JSON.stringify({ bug_type: '309', bundleID: app }) + '\n'
    const report = header + JSON.stringify(details)
    expect(isIphoneCrash(report, app, 456)).toBe(true)
    expect(isIphoneCrash(report, 'app.tabiki', 456)).toBe(false)
    expect(isIphoneCrash(report, app, 45)).toBe(false)
    expect(isIphoneCrash(header, app, 456)).toBe(false)
    expect(
      isIphoneCrash(
        header + JSON.stringify({ ...details, threads: [] }),
        app,
        456,
      ),
    ).toBe(false)
    expect(isIphoneCrash(report.replace('309', '298'), app, 456)).toBe(false)
  })

  it('gives iOS only a fixed marker, even when the query or the secret changes', () => {
    const first = testSignal(1)
    const next = testSignal(2)
    expect(first.startsWith('tabiki-check://example.invalid/s#')).toBe(true)
    expect(first).not.toBe(next)
    expect(first.split('#')[1]).toHaveLength(43)
    expect(() => testSignal(0)).toThrow()
  })

  it('reports both sides of each tap once and warns about any gap', () => {
    const log = new TapLog()
    const line = (text: string) => log.read('12:00:00 Db Chat[456] ' + text)
    line('Tabiki link before 1')
    line('Tabiki link after 1')
    line('Tabiki link before 2')
    line('Tabiki link after 1')
    line('Tabiki link after 8')
    expect(log.summary(2)).toMatch(/^::warning::.*3 of 4/)
    line('Tabiki link after 2')
    expect(log.summary(2)).toMatch(/^Debug markers.*4 of 4/)
    line('Dropped 9 messages')
    expect(log.summary(2)).toMatch(/^::warning::.*4 of 4/)
  })

  it('still fails on private text when a saved log misses debug markers', async () => {
    const audit = new Audit(value)
    const log = new TapLog()
    const read = audit.watch(
      'saved iPhone logs',
      process.execPath,
      [
        '-e',
        "console.log('Tabiki link before 1'); console.error('b'.repeat(3) + 'a'.repeat(16))",
      ],
      (line) => log.read(line),
    )
    await read()
    expect(log.summary(5)).toMatch(/^::warning::.*1 of 10/)
    expect(() => audit.finish()).toThrow(/^Private text in saved iPhone logs$/)
  })

  it('distinguishes a Mac control from a missing or invalid app report', () => {
    expect(crashProof(true, true, true)).toBe('checked')
    expect(crashProof(true, false, true)).toBe('checked')
    expect(crashProof(false, false, false)).toBe('unavailable')
    expect(crashProof(false, true, false)).toBe('host-only')
    expect(() => crashProof(false, false, true)).toThrow()
    expect(() => crashProof(false, true, true)).toThrow()
  })

  it('requires the crash of the process that received the link', () => {
    const app = 'app.tabiki.test'
    const header = 'FATAL EXCEPTION: main\nProcess: ' + app + ', PID: 456\n'
    const report =
      header +
      'android.app.RemoteServiceException$CrashedByAdbException: shell-induced crash'
    expect(isAndroidCrash(report, app, 456)).toBe(true)
    expect(isAndroidCrash(report, app, 45)).toBe(false)
    expect(isAndroidCrash(report, 'app.tabiki', 456)).toBe(false)
    expect(isAndroidCrash(header, app, 456)).toBe(false)
    expect(isAndroidCrash('', app, 456)).toBe(false)
  })

  it('finds the two ends of a link without repeating either in the error', () => {
    const audit = new Audit(value)
    audit.inspect('log', 'before ' + value.slice(0, 16))
    audit.inspect('crash report', Buffer.from(value.slice(-16), 'utf16le'))
    audit.inspect('recent apps', 'https://tabiki.app/s#' + value)
    expect(() => audit.finish()).toThrow(
      /^Private text in log, crash report, recent apps$/,
    )
  })

  it('checks both sides of a boundary between two buffers', async () => {
    const audit = new Audit(value)
    const end = audit.watch('split log', process.execPath, [
      '-e',
      "process.stdout.write('a'.repeat(8)); setTimeout(() => process.stdout.write('a'.repeat(8)), 50)",
    ])
    await end()
    expect(() => audit.finish()).toThrow(/^Private text in split log$/)
  })

  it('spots a clipped value in a file with big-endian text', () => {
    const audit = new Audit(value)
    audit.inspect(
      'saved state',
      Buffer.from(value.slice(13, 29), 'utf16le').swap16(),
    )
    expect(() => audit.finish()).toThrow(/^Private text in saved state$/)
  })

  it('fails when the phone gives no log', async () => {
    const audit = new Audit(value)
    const end = audit.watch('empty log', process.execPath, ['-e', ''])
    await expect(end()).rejects.toThrow(/^Incomplete empty log$/)
  })
})
