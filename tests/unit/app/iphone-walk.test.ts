import { describe, expect, it } from 'vitest'
import { missingLine, SAID } from '../../app/walk/lines'

const log = (...lines: readonly string[]) =>
  lines.map((line) => `10:00 [log] - WALK ${line}\n`).join('')

const SETUP = log(SAID.stops, SAID.saved)
const OPEN = log(SAID.map, SAID.day, SAID.stops, SAID.ticket)
const OFFLINE = log(SAID.licences, SAID.offline) + OPEN

describe('The lines of the walk on the virtual iPhone', () => {
  it('pass when each start did its own work', () => {
    expect(missingLine('setup', SETUP)).toBeUndefined()
    expect(missingLine('open', OPEN)).toBeUndefined()
    expect(missingLine('offline', OFFLINE)).toBeUndefined()
    expect(missingLine('save', log(SAID.save))).toBeUndefined()
    expect(missingLine('save-restart', log(SAID.saveRestart))).toBeUndefined()
    expect(missingLine('save', OPEN)).toBe(SAID.save)
    expect(missingLine('save-restart', log(SAID.save))).toBe(SAID.saveRestart)
    expect(missingLine('report', log(SAID.report))).toBeUndefined()
    expect(missingLine('report', OFFLINE)).toBe(SAID.report)
    expect(missingLine('cleanup', log(SAID.cleanup))).toBeUndefined()
    expect(missingLine('cleanup', log(SAID.report))).toBe(SAID.cleanup)
  })

  it('require a restore and a separate start with the same files', () => {
    const before = log(SAID.restored)
    const after = log(SAID.kept)
    expect(missingLine('restore', before)).toBeUndefined()
    expect(missingLine('restored', after)).toBeUndefined()
    expect(missingLine('restore', after)).toBe(SAID.restored)
    expect(missingLine('restored', before)).toBe(SAID.kept)
    expect(missingLine('restored', after + log('FAULT'))).toBeDefined()
  })

  it('fail when a later start brings the trip again', () => {
    expect(missingLine('open', SETUP)).toBe(SAID.map)
    expect(missingLine('offline', SETUP)).toBe(SAID.licences)
  })

  it('fail if the phone skips the licences or opens them late', () => {
    const map = log(SAID.offline)
    expect(missingLine('offline', map + OPEN)).toBe(
      'LICENCES The iPhone shows the terms without the web',
    )
    expect(missingLine('offline', map + log(SAID.licences) + OPEN)).toBe(
      SAID.offline,
    )
  })

  it('checks the order of the deletes and the last empty start', () => {
    expect(missingLine('two-trips', log(SAID.both))).toBeUndefined()
    expect(missingLine('two-trips', OPEN)).toBe(SAID.both)
    expect(missingLine('delete-one', log(SAID.other))).toBe(SAID.cold)
    expect(missingLine('delete-one', log(SAID.other, SAID.cold))).toBe(
      SAID.other,
    )
    expect(
      missingLine('delete-one', log(SAID.cold, SAID.other)),
    ).toBeUndefined()
    expect(missingLine('delete-all', log(SAID.gone))).toBe(SAID.question)
    expect(missingLine('delete-all', log(SAID.gone, SAID.question))).toBe(
      SAID.gone,
    )
    expect(
      missingLine('delete-all', log(SAID.question, SAID.gone)),
    ).toBeUndefined()
    expect(missingLine('empty', log(SAID.gone))).toBe(SAID.empty)
  })

  it('fail when a page without the web does not name its saved map', () => {
    expect(missingLine('offline', log(SAID.licences) + OPEN)).toBe(SAID.offline)
  })

  it('fail for each line that is not there', () => {
    for (const line of [SAID.map, SAID.day, SAID.stops, SAID.ticket])
      expect(missingLine('open', OPEN.replace(line, ''))).toBe(line)
  })

  it('fail when a line comes too early or with a fault', () => {
    const early = log(SAID.ticket, SAID.map, SAID.day, SAID.stops)
    expect(missingLine('open', early)).toBe(SAID.ticket)
    expect(missingLine('open', OPEN + log('FAULT Error'))).toBeDefined()
  })
})
