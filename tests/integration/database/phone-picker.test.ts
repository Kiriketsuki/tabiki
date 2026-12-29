// @vitest-environment node
import { expect, it } from 'vitest'
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { installSamples } from '@test/app/picker/samples'
import { parseFolder } from '@/lib/trkip-format'
import { validateForImport } from '@/domains/trip-data/validators/import-validator'
import { readTripZip } from '@/domains/trip-data/adapters/read-trip-files'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { device } from '@test/helpers/backup-device'
import { pickerFiles, checkImport } from '@test/app/picker/files'

it('gives Files the three samples from a separate app on the simulator only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tabiki-picker-'))
  try {
    const project = installSamples(dir, 'app.tabiki.test')
    const files = pickerFiles()
    expect(readdirSync(join(project, 'Examples')).sort()).toEqual(
      Object.keys(files).sort(),
    )
    for (const [name, bytes] of Object.entries(files))
      expect(readFileSync(join(project, 'Examples', name))).toEqual(bytes)
    const plist = readFileSync(join(project, 'Samples.plist'), 'utf8')
    const actual = readFileSync('ios/App/App/Info.plist', 'utf8')
    for (const key of [
      'UIFileSharingEnabled',
      'LSSupportsOpeningDocumentsInPlace',
    ]) {
      const enabled = new RegExp('<key>' + key + '</key>\\s*<true\\s*/>')
      expect(plist).toMatch(enabled)
      expect(actual).not.toMatch(enabled)
    }
    expect(readFileSync(join(project, 'Tabiki.swift'), 'utf8')).toContain(
      '"app.tabiki.test"',
    )
    expect(() => installSamples(dir, 'other')).toThrow(
      'Choose a Tabiki app for the simulator.',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('can preview the loose trip, import the week and detect a different ticket on disk', async () => {
  const files = pickerFiles()
  const preview = parseFolder(
    new Map([['trip.trkip', files['trip.trkip'].toString('utf8')]]),
  )
  expect(preview.validation.errors).toEqual([])
  expect(preview.data?.trip.name).toBe('Portugal Sample')
  expect(validateForImport(preview.data!, { isNewTrip: true }).errors).toEqual(
    [],
  )
  const { sql, db } = await device()
  try {
    const trips = new ImportService(
      db,
      () => Promise.resolve(null),
      () => Promise.resolve(false),
    )
    expect(
      (await trips.importTrip(readTripZip(files['week.zip']))).status,
    ).toBe('success')
    const ticket = files['ticket.pdf']
    expect(() => checkImport(sql, () => ticket)).toThrow()
    sql
      .prepare(
        `INSERT INTO booking_attachments VALUES ('copy','sample-flight-out','document','ticket.pdf','application/pdf','sample-flight-out/first-ticket.pdf',NULL,?,'2027-01-01')`,
      )
      .run(ticket.length)
    checkImport(sql, (path) => {
      expect(path).toBe('sample-flight-out/first-ticket.pdf')
      return ticket
    })
    expect(() => checkImport(sql, () => Buffer.alloc(ticket.length))).toThrow()
    sql.exec("DELETE FROM items WHERE id='lunch-market'")
    expect(() => checkImport(sql, () => ticket)).toThrow()
  } finally {
    sql.close()
  }
})
