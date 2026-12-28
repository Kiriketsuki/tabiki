// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Audit, isAndroidCrash } from '@test/app/links/audit'

const value = 'a'.repeat(16) + 'b'.repeat(11) + 'c'.repeat(16)

describe('The check of the phone logs', () => {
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
