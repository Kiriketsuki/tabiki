// @vitest-environment node
import { expect, it } from 'vitest'
import { sampleDevice } from '../../helpers/backup-device'
import { checkTarget, checkTrip, point, ROWS } from '../../app/update/check'

const apk = (code: number, name = 'app.tabiki.test') =>
  `package: name='${name}' versionCode='${code}' versionName='0.8.0'`

it('requires a fresh emulator and a newer build of the same test app', () => {
  expect(() => checkTarget('1', '', apk(7), apk(8))).not.toThrow()
  for (const [phone, installed, older, newer] of [
    ['0', '', apk(7), apk(8)],
    ['1', 'package:app.tabiki.test', apk(7), apk(8)],
    ['1', '', apk(6), apk(8)],
    ['1', '', apk(7), apk(7)],
    ['1', '', apk(9), apk(8)],
    ['1', '', apk(7, 'app.tabiki'), apk(8)],
    ['1', '', apk(7), apk(8, 'app.tabiki')],
    ['1', '', apk(7), ''],
  ]) {
    expect(() => checkTarget(phone, installed, older, newer)).toThrow()
  }
})

it('uses a visible label or description from the phone, including a line break', () => {
  const xml = `<hierarchy>
    <node text="Save" bounds="[2,0][10,0]" />
    <node text="Save" enabled="false" bounds="[2,0][10,24]" />
    <node text="Save" bounds="[20,80][40,120]" />
    <node text="" content-desc="Portugal Sample&#10;Europe" bounds="[8,6][12,10]" />
  </hierarchy>`
  expect(point(xml, /^Save$/)).toEqual([30, 100])
  expect(point(xml, /Portugal Sample .*Europe/)).toEqual([10, 8])
  expect(point(xml, /^Trips$/)).toBeUndefined()
})

it('sees a lost stop, a lost edit, a second edit or a file in the wrong booking', async () => {
  const { sql } = await sampleDevice()
  const read = () =>
    sql
      .prepare(ROWS)
      .all()
      .map((row) => row.line)
      .join('\n')
  try {
    sql.exec("DELETE FROM trips WHERE id = 'second'")
    expect(() => checkTrip(read())).toThrow(/edit/)
    sql.exec(
      "UPDATE items SET name = 'TrainToBelem' WHERE id = 'metro-to-hotel'",
    )
    const before = read()
    checkTrip(before)
    checkTrip(read(), before)
    for (const change of [
      "DELETE FROM items WHERE id = 'metro-to-hotel'",
      "UPDATE items SET name = 'Metro to the hotel' WHERE id = 'metro-to-hotel'",
      "UPDATE items SET name = 'Late' WHERE id = 'arrive-lisbon'",
      "UPDATE booking_attachments SET filename = 'waiting.pdf'",
      "INSERT INTO booking_attachments SELECT 'other', booking_id, kind, 'waiting.pdf', mime_type, 'other.pdf', NULL, 2, created_at FROM booking_attachments",
    ]) {
      sql.exec('SAVEPOINT change')
      sql.exec(change)
      expect(() => checkTrip(read(), before)).toThrow()
      sql.exec('ROLLBACK TO change; RELEASE change')
    }
  } finally {
    sql.close()
  }
})
