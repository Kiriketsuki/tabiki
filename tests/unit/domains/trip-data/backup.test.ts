// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate'
import { device, sampleDevice, wrongDate } from '@test/helpers/backup-device'
import type { RestoreQuestion } from '@/domains/trip-data/services/backup-comparison'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ExportService } from '@/domains/trip-data/services/export-service'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { parseFolder } from '@/lib/trkip-format'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'

type Device = Awaited<ReturnType<typeof device>>

// Older versions of the app did not turn the rules of the database on.
const AS_OLD_VERSION = 'PRAGMA foreign_keys = OFF;'

async function exportFiles(source: Device) {
  const repo = new TripRepository(source.db)
  const exported = await new ExportService((id) =>
    repo.findWithEverything(id),
  ).exportTrip('portugal-sample')
  return new Map(exported.files)
}

function importer(target: Device) {
  const repo = new TripRepository(target.db)
  return new ImportService(
    target.db,
    (id) => repo.findWithEverything(id),
    async (id) => (await repo.findById(id)) !== null,
  )
}

async function exportSample(source: Device) {
  const folder = parseFolder(await exportFiles(source)).data
  if (!folder) throw new Error('Could not parse sample')
  return folder
}

describe('All trips backup', () => {
  it('moves every field in all data tables and every attachment to an empty device', async () => {
    const source = await sampleDevice()
    const before = await source.snapshot()
    expect(Object.keys(before.records)).toHaveLength(14)
    for (const [table, rows] of Object.entries(before.records)) {
      expect(rows.length, table).toBeGreaterThan(0)
      for (const column of Object.keys(rows[0])) {
        expect(
          rows.some((row) => row[column] != null),
          table + '.' + column,
        ).toBe(true)
      }
    }
    const archive = await source.backup.create()
    const zip = unzipSync(archive)
    expect(JSON.parse(strFromU8(zip['manifest.json'])).version).toBe(1)
    expect(strFromU8(zip['portugal-sample.trkip/trip.trkip'])).toContain(
      'Portugal Sample',
    )
    // A person can also import the readable files as a trip.
    expect(strFromU8(zip['portugal-sample.trkip/trip.trkip'])).toMatch(
      /budget:\n +excluded: (?:true|false)/,
    )
    expect(strFromU8(zip['portugal-sample.trkip/day-1.trkip'])).toContain(
      'Lisbon',
    )
    expect(zip['second.trkip/trip.trkip']).toBeDefined()
    expect(
      zip['portugal-sample.trkip/attachments/sample-flight-out/ticket.pdf'],
    ).toEqual(new Uint8Array([0, 128, 255]))
    const target = await device()
    const confirm = vi.fn()
    expect(await target.backup.restore(archive, confirm)).toBe(2)
    expect(confirm).not.toHaveBeenCalled()
    expect(await target.snapshot()).toEqual(before)
  })

  it('asks about each overlap and keeps newer local records and files on Cancel', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    target.sql.exec(
      "UPDATE trips SET updated_at='2099-01-01' WHERE id='portugal-sample'; UPDATE items SET name='Changed'; UPDATE bookings SET notes='Updated'; DELETE FROM trips WHERE id='second'",
    )
    target.files.set('sample-flight-out/ticket.pdf', new Blob(['new']))
    const before = await target.snapshot()
    const confirm = vi.fn(() => false)
    expect(await target.backup.restore(backup, confirm)).toBe(1)
    expect(confirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        backup: 'Portugal Sample',
        position: 1,
        total: 1,
      }),
    )
    expect(target.records().trips).toHaveLength(2)
    expect(target.records().bookings).toEqual(before.records.bookings)
    expect((await target.snapshot()).files).toEqual(before.files)
  })

  it('keeps the newest rate for each pair without asking when the trips match', async () => {
    const target = await sampleDevice()
    target.sql.exec(`
      INSERT INTO exchange_rate_cache VALUES
        ('EUR','USD',1.1,'2027-01-02'),
        ('EUR','GBP',0.8,'2027-01-02'),
        ('EUR','JPY',160,'2027-01-02'),
        ('USD','SGD',1.3,'2027-01-02');
    `)
    const archive = await target.backup.create()
    target.sql.exec(`
      UPDATE exchange_rate_cache SET rate=1.4, fetched_at='2027-01-01' WHERE base_currency='EUR' AND target_currency='SGD';
      UPDATE exchange_rate_cache SET rate=1.2, fetched_at='2027-01-03' WHERE target_currency='USD';
      UPDATE exchange_rate_cache SET rate=0.9 WHERE target_currency='GBP';
      UPDATE exchange_rate_cache SET fetched_at='2027-01-01' WHERE target_currency='JPY';
      DELETE FROM exchange_rate_cache WHERE base_currency='USD';
    `)
    const confirm = vi.fn(() => false)
    expect(await target.backup.restore(archive, confirm)).toBe('identical')
    expect(confirm).not.toHaveBeenCalled()
    expect(
      target
        .records()
        .exchange_rate_cache.map(
          ({ base_currency, target_currency, rate, fetched_at }) => [
            base_currency,
            target_currency,
            rate,
            fetched_at,
          ],
        ),
    ).toEqual([
      ['EUR', 'GBP', 0.9, '2027-01-02'],
      ['EUR', 'JPY', 160, '2027-01-02'],
      ['EUR', 'SGD', 1.45, '2027-01-02'],
      ['EUR', 'USD', 1.2, '2027-01-03'],
      ['USD', 'SGD', 1.3, '2027-01-02'],
    ])
  })

  it.each([true, false])(
    'asks only about the changed trip and takes the newer rate (replace %s)',
    async (replace) => {
      const target = await sampleDevice()
      const archive = await target.backup.create()
      target.sql.exec(`
        UPDATE bookings SET notes='Updated';
        UPDATE exchange_rate_cache SET rate=1.4, fetched_at='2027-01-01';
      `)
      const confirm = vi.fn(() => replace)
      expect(await target.backup.restore(archive, confirm)).toBe(
        replace ? 1 : 0,
      )
      expect(confirm).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ backup: 'Portugal Sample', total: 1 }),
      )
      expect(target.records().exchange_rate_cache[0]).toMatchObject({
        rate: 1.45,
        fetched_at: '2027-01-02',
      })
    },
  )

  it('replaces a trip only with permission and keeps newer rates even without cascades', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    target.sql.exec(
      "PRAGMA foreign_keys=OFF; UPDATE bookings SET notes='Updated'; UPDATE exchange_rate_cache SET rate=2, fetched_at='2099-01-01'",
    )
    target.files.set('sample-flight-out/ticket.pdf', new Blob(['new']))
    expect(await target.backup.restore(backup, () => true)).toBe(1)
    const rows = target.records()
    expect(rows.bookings[0].notes).toBe('Sample note')
    expect(rows.exchange_rate_cache[0].rate).toBe(2)
    const path = String(rows.booking_attachments[0].file_path)
    expect((await target.snapshot()).files[path]).toEqual(
      new Uint8Array([0, 128, 255]),
    )
  })

  it.each([1, 2])(
    'keeps the original trips if file %i fills the phone',
    async (failure) => {
      const archive = await (await sampleDevice()).backup.create()
      const target = await device()
      const before = await target.snapshot()
      const full = new DOMException('No room', 'QuotaExceededError')
      const set = target.files.set.bind(target.files)
      let writes = 0
      vi.spyOn(target.files, 'set').mockImplementation((path, file) => {
        if (++writes === failure) throw full
        return set(path, file)
      })
      await expect(target.backup.restore(archive, () => true)).rejects.toBe(
        full,
      )
      expect(await target.snapshot()).toEqual(before)
    },
  )

  it('rolls back replacements and staged files if a later insert fails', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    target.sql.exec(
      `UPDATE bookings SET notes='Keep'; UPDATE trips SET name='Keep' WHERE id='second'; CREATE TRIGGER fail BEFORE INSERT ON trips WHEN NEW.id='second' BEGIN SELECT RAISE(ABORT,'No space'); END;`,
    )
    target.files.clear()
    const before = await target.snapshot()
    await expect(target.backup.restore(backup, () => true)).rejects.toThrow(
      'No space',
    )
    expect(await target.snapshot()).toEqual(before)
  })

  it('leaves every table and file alone when it cannot read the backup', async () => {
    const target = await sampleDevice()
    const backup = await target.backup.create()
    // A file without a row can be the only remaining copy of a ticket.
    target.files.set('second/ticket.pdf', new Blob(['keep']))
    const snapshot = () => target.snapshot({ allTables: true })
    const before = await snapshot()
    const confirm = vi.fn(() => true)
    function change(name: string, text: string) {
      const files = unzipSync(backup)
      files[name] = strToU8(text)
      return zipSync(files, { level: 0 })
    }
    const unreadable =
      'Tabiki cannot read this file as a backup. Nothing changed on this device.'
    for (const [file, message] of [
      [
        await wrongDate(backup),
        'A trip in this backup has a wrong date. Nothing changed on this device.',
      ],
      [
        change('manifest.json', '{"version":2}'),
        'This backup needs a different version of Tabiki. Nothing changed on this device.',
      ],
      [strToU8('No ZIP'), unreadable],
      [change('manifest.json', '{}'), unreadable],
      [change('manifest.json', '{'), unreadable],
      [change('portugal-sample.trkip/records.json', '{}'), unreadable],
      [
        change(
          'portugal-sample.trkip/attachments/sample-flight-out/ticket.pdf',
          '',
        ),
        unreadable,
      ],
    ] as const) {
      await expect(target.backup.restore(file, confirm)).rejects.toMatchObject({
        message,
      })
      expect(await snapshot()).toEqual(before)
    }
    expect(confirm).not.toHaveBeenCalled()
  })

  it('omits links and routes that an older version left, without editing the device', async () => {
    const source = await sampleDevice()
    source.sql.exec(
      `${AS_OLD_VERSION} DELETE FROM items WHERE id='arrive-lisbon'`,
    )
    const target = await device()
    await target.backup.restore(await source.backup.create(), () => false)
    const deletedStop = { item_id: 'arrive-lisbon' }
    expect(source.records().booking_item_links).toHaveLength(5)
    expect(source.records().booking_item_links).toContainEqual(
      expect.objectContaining(deletedStop),
    )
    expect(source.records().routes).toHaveLength(1)
    expect(target.records().booking_item_links).toHaveLength(4)
    expect(target.records().booking_item_links).not.toContainEqual(
      expect.objectContaining(deletedStop),
    )
    expect(target.records().routes).toHaveLength(0)
    expect(target.records().bookings).toHaveLength(3)
    expect(target.records().trips).toHaveLength(2)
  })

  it.each(['merge', 'import'])(
    'saves the pins of the days after a %s',
    async (operation) => {
      const original = await sampleDevice()
      const folder = await exportSample(original)
      const source = operation === 'import' ? await device() : original
      if (operation === 'merge') {
        const local = await new TripRepository(source.db).findWithEverything(
          'portugal-sample',
        )
        if (!local) throw new Error('Missing sample')
        const changed = {
          ...folder,
          days: folder.days.map((day) => ({ ...day, title: 'Changed' })),
        }
        const plan = computeMergePlan(changed, local)
        await applyMergePlan(
          plan,
          new Map(
            plan.conflictingDays.map((day) => [day.date, 'take-incoming']),
          ),
          source.db,
        )
      } else {
        await importer(source).importTrip(await exportFiles(original))
      }
      if (operation === 'import')
        for (const [name, file] of original.files) source.files.set(name, file)
      const target = await device()
      await target.backup.restore(await source.backup.create(), () => false)
      expect(target.records().days).toHaveLength(7)
      const { days, pins, routes } = target.records()
      const firstDay = days.find((day) => day.day_number === 1)
      expect(pins.map((pin) => pin.day_id)).toEqual([firstDay?.id])
      // A trip file holds no routes. The app computes them after an import.
      expect(routes).toHaveLength(operation === 'import' ? 0 : 1)
    },
  )

  it('restores a deleted booking over its orphan links, overrides and attachments', async () => {
    const target = await sampleDevice()
    const before = await target.snapshot()
    const archive = await target.backup.create()
    target.sql.exec(
      `${AS_OLD_VERSION} DELETE FROM bookings WHERE id='sample-flight-out'`,
    )
    expect(target.records().booking_attachments).toHaveLength(1)
    await target.backup.restore(archive, () => true)
    expect(await target.snapshot()).toEqual(before)
  })

  it('saves the rest and reports a missing file after a normal trip import', async () => {
    const original = await sampleDevice()
    original.sql.exec('DELETE FROM pins')
    const source = await device()
    await importer(source).importTrip(await exportFiles(original))
    const skipped = vi.fn()
    const archive = await source.backup.create(skipped)
    expect(skipped).toHaveBeenCalledWith('ticket.pdf')
    const target = await device()
    await target.backup.restore(archive, () => false)
    expect(target.records().booking_attachments).toHaveLength(0)
    expect(target.records().bookings).toHaveLength(3)
    expect(target.records().days).toHaveLength(7)
  })

  it('keeps an original file when only its thumbnail is missing', async () => {
    const source = await sampleDevice()
    source.files.delete('sample-flight-out/thumb.png')
    const skipped = vi.fn()
    const target = await device()
    await target.backup.restore(
      await source.backup.create(skipped),
      () => false,
    )
    expect(skipped).toHaveBeenCalledWith('thumb.png')
    expect(target.records().booking_attachments[0].thumbnail_path).toBeNull()
    expect(target.files.size).toBe(1)
  })

  it('skips exact matches and names local losses without unreliable dates', async () => {
    const target = await sampleDevice()
    target.sql.exec("UPDATE trips SET updated_at='2027-01-01'")
    const archive = await target.backup.create()
    const confirm = vi.fn((_question: RestoreQuestion) => false)
    expect(await target.backup.restore(archive, confirm)).toBe('identical')
    expect(confirm).not.toHaveBeenCalled()
    target.sql.exec(`
      UPDATE trips SET name='Porto',updated_at='2027-02-02' WHERE id='portugal-sample';
      INSERT INTO days (id,trip_id,format_version,date,day_number,title) VALUES
        ('extra','portugal-sample','1.0','2027-05-17',8,'Beach'),
        ('extra2','portugal-sample','1.0','2027-05-18',9,'Market'),
        ('extra3','portugal-sample','1.0','2027-05-19',10,'River');
      INSERT INTO items(id,day_id,type,name,sort_order) VALUES ('stop','extra','activity','Walk',0);
      INSERT INTO bookings(id,trip_id,type,name,created_at,updated_at) VALUES ('local','portugal-sample','generic','Boat','2027-01-01','2027-01-02');
      INSERT INTO booking_attachments SELECT 'pass',booking_id,kind,'boarding-pass.pdf',mime_type,'sample-flight-out/pass.pdf',NULL,3,created_at FROM booking_attachments;
      INSERT INTO pins SELECT 'beach',trip_id,source,day_id,sort_order,lat,lng,'Secret beach',address,place_id,poi_data,created_at,updated_at FROM pins;
    `)
    target.files.set('sample-flight-out/pass.pdf', new Blob(['123']))
    expect(await target.backup.restore(archive, confirm)).toBe(0)
    expect(confirm).toHaveBeenCalledTimes(1)
    const question = confirm.mock.calls[0][0]
    expect(question.sections[0].heading).toBe('You will lose')
    expect(JSON.stringify(question)).not.toMatch(
      /changed|2027-01-01|2027-02-02/i,
    )
    for (const text of [
      'Porto',
      'Portugal Sample',
      '3 days',
      'Beach',
      '1 stop',
      'Walk',
      '1 booking',
      'Boat',
      '1 file',
      'boarding-pass.pdf',
      '1 saved place',
      'Secret beach',
    ])
      expect(JSON.stringify(question)).toContain(text)
    expect(target.records().days).toHaveLength(10)
  })

  it('describes an edit in every trip table and fails when a table lacks a case', async () => {
    const target = await sampleDevice()
    const archive = await target.backup.createForTrip('portugal-sample')
    // An edit also sets the date of the trip. Only the edit needs a line.
    target.sql.exec(
      "UPDATE trips SET updated_at='2027-01-01' WHERE id='portugal-sample'",
    )
    const unchanged = vi.fn(() => false)
    expect(await target.backup.restore(archive, unchanged)).toBe('identical')
    expect(unchanged).not.toHaveBeenCalled()
    const edits: Record<string, [string, RegExp]> = {
      trips: ["SET body='A note' WHERE id='portugal-sample'", /trip details/i],
      destinations: [
        "SET country='Portugal' WHERE sort_order=0",
        /1 destination/i,
      ],
      days: ["SET body='Walk' WHERE day_number=1", /1 day/i],
      items: [
        "SET cost_amount=2050 WHERE id='lunch-market'",
        /1 stop.*Lunch at the food market/i,
      ],
      bookings: [
        "SET notes='Check in' WHERE id='sample-flight-out'",
        /1 booking/i,
      ],
      trip_tags: ["SET tag='train'", /1 tag/i],
      routes: ['SET distance_m=456', /1 route/i],
      pins: ["SET name='Secret beach'", /1 saved place.*Secret beach/i],
      booking_item_links: [
        "SET item_id='metro-to-hotel' WHERE item_id='arrive-lisbon'",
        /1 stop with a booking/i,
      ],
      booking_attachments: [
        "SET filename='boarding-pass.pdf'",
        /1 file.*boarding-pass\.pdf/i,
      ],
      budget_plans: [
        'SET total_amount=3000',
        /budget.*SGD\s3,000.*SGD\s2,500/i,
      ],
      budget_categories: [
        'SET allocated_amount=800',
        /1 budget category.*Hotels/,
      ],
      booking_budget_overrides: ['SET excluded=0', /1 own budget choice/i],
    }
    expect([...Object.keys(edits), 'exchange_rate_cache'].sort()).toEqual(
      Object.keys(target.records()).sort(),
    )
    for (const [table, [change, expected]] of Object.entries(edits)) {
      target.sql.exec(`BEGIN; UPDATE ${table} ${change}`)
      const confirm = vi.fn((_question: RestoreQuestion) => false)
      await target.backup.restore(archive, confirm)
      const lines = confirm.mock.calls.flatMap(([question]) =>
        question.sections.flatMap((section) => section.lines),
      )
      expect(confirm, table).toHaveBeenCalledTimes(1)
      expect(
        lines.some((line) => line.label === 'Trip details'),
        table,
      ).toBe(table === 'trips')
      expect(
        lines.some((line) =>
          expected.test([line.label, ...line.names].join(' ')),
        ),
        table,
      ).toBe(true)
      target.sql.exec('ROLLBACK')
    }
  })

  it.each(['file_path', 'thumbnail_path'])(
    'checks the bytes when a restore gives a ticket a new %s',
    async (field) => {
      const source = await sampleDevice()
      const archive = await source.backup.create()
      const target = await device()
      for (const path of source.files.keys())
        target.files.set(path, new Blob(['other']))
      const confirm = vi.fn(() => false)
      expect(await target.backup.restore(archive, confirm)).toBe(2)
      const path = String(target.records().booking_attachments[0][field])
      expect(source.files.has(path)).toBe(false)
      expect(await target.backup.restore(archive, confirm)).toBe('identical')
      expect(confirm).not.toHaveBeenCalled()

      target.files.set(path, new Blob(['changed']))
      expect(await target.backup.restore(archive, confirm)).toBe(0)
      expect(confirm).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          sections: [
            {
              heading: 'Different on this device',
              lines: [{ label: '1 file', names: ['ticket.pdf'] }],
            },
          ],
        }),
      )
    },
  )

  it('names different file contents even when every database field matches', async () => {
    const target = await sampleDevice()
    const archive = await target.backup.create()
    target.files.set('sample-flight-out/ticket.pdf', new Blob(['new']))
    const confirm = vi.fn(() => false)
    await target.backup.restore(archive, confirm)
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        sections: [
          {
            heading: 'Different on this device',
            lines: [{ label: '1 file', names: ['ticket.pdf'] }],
          },
        ],
      }),
    )
  })

  it.each([
    "UPDATE booking_attachments SET file_path='tickets/ticket.pdf'",
    "UPDATE trips SET id='bad/id' WHERE id='portugal-sample'",
  ])('leaves out only the invalid trip after %s', async (sql) => {
    const source = await sampleDevice()
    source.sql.exec("UPDATE trips SET name='Other trip' WHERE id='second'")
    source.sql.exec(`${AS_OLD_VERSION} ${sql}`)
    const skippedTrip = vi.fn()
    const archive = await source.backup.create(undefined, skippedTrip)
    expect(skippedTrip).toHaveBeenCalledExactlyOnceWith('Portugal Sample')
    const files = unzipSync(archive)
    expect(
      Object.keys(files).every(
        (path) =>
          path === 'rates.json' ||
          path === 'manifest.json' ||
          path.startsWith('second.trkip/'),
      ),
    ).toBe(true)
    const target = await device()
    expect(await target.backup.restore(archive, () => false)).toBe(1)
    expect(target.records().trips[0].name).toBe('Other trip')
  })

  it('does not create an empty ZIP if every trip fails', async () => {
    const source = await sampleDevice()
    source.sql.exec(
      "DELETE FROM trips WHERE id='second'; UPDATE booking_attachments SET file_path='tickets/ticket.pdf'",
    )
    const skippedTrip = vi.fn()
    await expect(source.backup.create(undefined, skippedTrip)).rejects.toThrow()
    expect(skippedTrip).toHaveBeenCalledWith('Portugal Sample')
  })

  it.each(['short', 'throw'])(
    'reports a %s write and restores the other files and trips',
    async (mode) => {
      const source = await sampleDevice()
      source.sql.exec(
        "INSERT INTO booking_attachments SELECT 'good',booking_id,kind,'good.pdf',mime_type,'sample-flight-out/good.pdf',NULL,3,created_at FROM booking_attachments",
      )
      source.files.set('sample-flight-out/good.pdf', new Blob(['123']))
      const target = await device()
      const service = new BackupService(target.db, {
        listAttachmentPaths: () => Promise.resolve([...target.files.keys()]),
        readAttachment(path) {
          const file = target.files.get(path)
          if (!file) throw new DOMException('Missing', 'NotFoundError')
          return Promise.resolve(file)
        },
        writeAttachment(path, file) {
          if (path.endsWith('ticket.pdf') && mode === 'throw')
            throw new Error('Full')
          target.files.set(
            path,
            path.endsWith('ticket.pdf') ? new Blob() : file,
          )
          return Promise.resolve()
        },
        deleteAttachment(path) {
          target.files.delete(path)
          return Promise.resolve()
        },
      })
      const skipped = vi.fn()
      expect(
        await service.restore(
          await source.backup.create(),
          () => false,
          skipped,
        ),
      ).toBe(2)
      expect(skipped).toHaveBeenCalledWith('ticket.pdf')
      expect(
        target.records().booking_attachments.map((row) => row.filename),
      ).toEqual(['good.pdf'])
      expect([...target.files.keys()]).toEqual(['sample-flight-out/good.pdf'])
    },
  )

  it('accepts a compressed ZIP after repacking with a parent folder', async () => {
    const source = await sampleDevice()
    const files = unzipSync(await source.backup.create())
    const target = await device()
    const archive = zipSync(
      Object.fromEntries(
        Object.entries(files).map(([name, bytes]) => ['sample/' + name, bytes]),
      ),
    )
    await target.backup.restore(archive, () => false)
    expect(await target.snapshot()).toEqual(await source.snapshot())
  })
})
