// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Audit, isAndroidCrash } from '@test/app/links/audit'
import {
  isIphoneCrash,
  IphoneLog,
  controlWords,
} from '@test/app/links/iphone-log'

const value = 'a'.repeat(16) + 'b'.repeat(11) + 'c'.repeat(16)

describe('The check of the phone logs', () => {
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

  it('names only known sources, never the contents of an iPhone log', () => {
    const log = new IphoneLog(value, 'z'.repeat(43))
    const line = JSON.stringify({
      processImagePath: '/example/Chat',
      senderImagePath: '/example/UIKitCore',
      subsystem: value,
      category: value,
      formatString: 'Open %{private}@ ' + value,
      eventMessage: 'tabiki-check://example/s#' + value,
    })
    log.read(line)
    log.read(line)
    log.read(
      JSON.stringify({
        processImagePath: value,
        senderImagePath: value,
        eventMessage: 'z'.repeat(16),
        formatString: '%{public}@',
      }),
    )
    const summary = log.summary()
    expect(summary).toContain('live')
    expect(summary).toContain('Chat')
    expect(summary).toContain('UIKitCore')
    expect(summary).toContain('private')
    expect(summary).toContain('stopped')
    expect(summary).toContain('public')
    expect(summary).not.toContain('tabiki-check:')
    expect(summary).not.toContain(value.slice(0, 16))
    expect(summary).not.toContain('z'.repeat(16))
  })

  it('counts the three independent simulator controls without repeating them', () => {
    const log = new IphoneLog(value, 'z'.repeat(43))
    log.read(
      JSON.stringify({
        eventMessage: 'tabiki-control://example/s#' + controlWords.link,
      }),
    )
    log.read(
      JSON.stringify({
        eventMessage: controlWords.public + ' ' + controlWords.private,
      }),
    )
    for (const marker of Object.values(controlWords))
      expect(log.summary()).not.toContain(marker)
    expect(log.summary()).toContain('control link')
    expect(log.summary()).toContain('public marker')
    expect(log.summary()).toContain('private marker')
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
