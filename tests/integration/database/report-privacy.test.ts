import { readFileSync } from 'node:fs'
import { Blob as NodeBlob } from 'node:buffer'
import { webcrypto } from 'node:crypto'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { device, sampleDevice } from '@test/helpers/backup-device'
import { watchPageFiles } from '@/app/page-files'
import { makeReport } from '@/app/report'
import { shareReport } from '@/app/report-file'
import { useImportStore } from '@/domains/trip-data/stores/import-store'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { browserFiles } from '@/domains/booking/services/attachment-store'
import { OpenService } from '@/domains/sharing/services/open-service'
import {
  FollowedTripRepository,
  OutdatedVersionError,
} from '@/domains/sharing/repositories/FollowedTripRepository'
import * as lock from '@/domains/sharing/services/share-lock'
import { SerialSqlite } from '@/shared/db/SerialSqlite'
import { recordFault, reportLog } from '@/shared/report-log'

// A name, a place, a date, a code, a note, a price, a file, an address and a point.
const privateWords = [
  'Quillwhistle',
  'Lilaclighthouse',
  '2027-05-10',
  'VIOLET761',
  'Cobalttrumpet',
  '873913',
  'Rosemarble.pdf',
  'gull.invalid',
  '38.7742',
  '-9.1342',
  'Moonbean',
  'Lisbon',
  'Porto',
  'Portugal',
  'EXAMPLE2',
  'sample-flight-out',
  'trip.trkip',
]
const secret = privateWords.join(' ') + ' https://gull.invalid/#Moonbean'
const failure = new Error(secret)
failure.name = 'Quillwhistle'
failure.stack =
  'at Rosemarble (https://gull.invalid/assets/Moonbean-Quillwhi.js:8:12)'

class BrokenSave extends SerialSqlite {
  protected assertReady() {}
  protected run(): Promise<never> {
    return Promise.reject(failure)
  }
}

/** Read the one file that the share menu would receive, including its name. */
async function shareAsFile(report: string) {
  const share = vi
    .fn<(data: ShareData) => Promise<void>>()
    .mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { share })
  await shareReport(report)
  expect(share).toHaveBeenCalledTimes(1)
  const [data] = share.mock.calls[0]
  expect(Object.keys(data)).toEqual(['files'])
  expect(data.files).toHaveLength(1)
  const file = data.files![0]
  expect(file.name).toBe('tabiki-report.txt')
  return new Promise<FileReader['result']>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsText(file)
  })
}

async function losePageFile() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/:id',
        component: () => {
          window.dispatchEvent(
            Object.assign(new Event('vite:preloadError'), { payload: failure }),
          )
          return Promise.reject(failure)
        },
      },
    ],
  })
  const reload = vi.fn()
  watchPageFiles(router, reload)
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(''))),
  )
  await expect(router.push('/Moonbean')).rejects.toBe(failure)
  await vi.waitFor(() => expect(reload).toHaveBeenCalled())
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})

it('keeps the real fault when a restore looks for 25 tickets on an empty device', async () => {
  vi.stubGlobal('Blob', NodeBlob)
  vi.stubGlobal('crypto', webcrypto)
  const source = await sampleDevice()
  const target = await device()
  try {
    source.sql.exec(
      "DELETE FROM booking_attachments; DELETE FROM trips WHERE id='second'",
    )
    source.files.clear()
    const add = source.sql.prepare(`INSERT INTO booking_attachments VALUES
      (?, 'sample-flight-out', 'document', ?, 'text/plain', ?, NULL, 1, '2027-01-01')`)
    for (let i = 0; i < 25; i++) {
      const name = `Quillwhistle-${i}.txt`
      const path = 'sample-flight-out/' + name
      add.run(String(i), name, path)
      source.files.set(path, new Blob(['x']))
    }
    const archive = await source.backup.create()
    vi.spyOn(browserFiles, 'get').mockImplementation((path) =>
      Promise.resolve(target.files.get(path)),
    )
    vi.spyOn(browserFiles, 'add').mockImplementation((path, file) => {
      target.files.set(path, file)
      return Promise.resolve()
    })
    recordFault('fault:page')
    const restored = await new BackupService(target.db).restore(
      archive,
      () => true,
    )
    expect(restored).toBe(1)
    expect(target.files.size).toBe(25)
    expect(reportLog()?.faults.map(({ code }) => code)).toEqual(['page'])
  } finally {
    source.sql.close()
    target.sql.close()
  }
})

it('keeps a refused batch out of the saves but records a failed write or commit', async () => {
  class Batch extends SerialSqlite {
    protected assertReady() {}
    failOn = ''
    protected run(sql: string) {
      return sql === this.failOn ? Promise.reject(failure) : Promise.resolve([])
    }
  }
  const db = new Batch()
  const statements = [{ sql: 'UPDATE trips SET name=?', params: [secret] }]
  const stop = new OutdatedVersionError()
  await expect(
    db.executeBatch(statements, () => Promise.reject(stop)),
  ).rejects.toBe(stop)
  expect(reportLog()?.faults).toEqual([])
  expect(reportLog()?.save).toEqual([])
  for (const sql of [statements[0].sql, 'COMMIT']) {
    db.failOn = sql
    await expect(
      db.executeBatch(statements, () => Promise.resolve()),
    ).rejects.toBe(failure)
  }
  expect(reportLog()?.faults.map(({ code }) => code)).toEqual(['save', 'save'])
  expect(reportLog()?.save).toHaveLength(2)
})

it('keeps words of the sample trip out of seven real fault paths and the finished report', async () => {
  setActivePinia(createPinia())
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const { db, sql } = await sampleDevice()
  try {
    sql.exec(`
      DELETE FROM trips WHERE id = 'second';
      UPDATE trips SET name='Quillwhistle', body='Cobalttrumpet';
      UPDATE items SET location_name='Lilaclighthouse', cost_amount=873913;
      UPDATE bookings SET confirmation_code='VIOLET761', notes='https://gull.invalid/#Moonbean';
      UPDATE booking_attachments SET filename='Rosemarble.pdf';
    `)
    sql
      .prepare('UPDATE bookings SET provider=?')
      .run(['Moonbean', 'gull.invalid'].join('@'))
    localStorage.setItem('trkip:map:viewport:Quillwhistle', secret)

    const trip = readFileSync(
      'tests/fixtures/portugal-sample/trip.trkip',
      'utf8',
    )
    const fail = vi.fn(() => Promise.reject(failure))
    await useImportStore().startImport(
      new Map([['trip.trkip', trip]]),
      db,
      fail,
      fail,
    )
    expect(fail).toHaveBeenCalled()
    await expect(
      new BrokenSave().execute('UPDATE trips SET name=?', [secret]),
    ).rejects.toBe(failure)
    useMapCoreStore().setError(secret)
    await expect(
      new AttachmentService().readTicket('Rosemarble.pdf'),
    ).rejects.toThrow()
    vi.spyOn(lock, 'deriveShareKeys').mockRejectedValue(failure)
    const sharing = new OpenService({
      followed: new FollowedTripRepository(db),
      store: { check: fail, get: fail },
    })
    await expect(sharing.open(secret)).rejects.toBe(failure)
    await expect(
      new BackupService({ ...db, execute: fail }).create(),
    ).rejects.toBe(failure)
    await losePageFile()

    const query = vi.spyOn(db, 'execute')
    const report = await makeReport(db)
    expect(query).toHaveBeenCalledTimes(1)
    expect(query.mock.calls[0][0]).not.toMatch(
      /\b(?:name|notes|filename|body|confirmation_code|location_lat)\b/i,
    )
    expect(report).toContain('Trips: 1\nStops: 40\nBookings: 3\nFiles: 1')
    for (const label of [
      'Import',
      'Save',
      'Map',
      'Ticket',
      'Share',
      'Backup',
      'Page file',
    ]) {
      expect(report).toContain(label + ' failed')
    }
    const saved = localStorage.getItem('tabiki:report')
    expect(saved).toBeTruthy()
    const fileText = await shareAsFile(report)
    expect(fileText).toBe(report)
    // The phone also counts the space outside of its web view.
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    vi.stubGlobal('navigator', {
      userAgent: 'Android 15',
      language: 'en',
      storage: { estimate: () => Promise.resolve({ usage: 2 * 1024 * 1024 }) },
    })
    sql.exec('UPDATE booking_attachments SET size_bytes=8388608')
    const phoneReport = await makeReport(db)
    expect(phoneReport).toContain('Tabiki: App')
    expect(phoneReport).toContain('Trips: 1\nStops: 40\nBookings: 3\nFiles: 1')
    const space = /Space in use: about (\d+) MB/.exec(phoneReport)
    expect(Number(space?.[1])).toBeGreaterThanOrEqual(10)
    for (const word of privateWords) {
      expect(saved).not.toContain(word)
      expect(fileText).not.toContain(word)
      expect(phoneReport).not.toContain(word)
    }
  } finally {
    sql.close()
  }
})
