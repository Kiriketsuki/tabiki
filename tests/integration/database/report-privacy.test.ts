import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { sampleDevice } from '@test/helpers/backup-device'
import { watchPageFiles } from '@/app/page-files'
import { makeReport } from '@/app/report'
import { useImportStore } from '@/domains/trip-data/stores/import-store'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { OpenService } from '@/domains/sharing/services/open-service'
import { FollowedTripRepository } from '@/domains/sharing/repositories/FollowedTripRepository'
import * as lock from '@/domains/sharing/services/share-lock'
import { SerialSqlite } from '@/shared/db/SerialSqlite'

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
      new AttachmentService().readAttachment('Rosemarble.pdf'),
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
    for (const word of privateWords) {
      expect(saved).not.toContain(word)
      expect(report).not.toContain(word)
    }
  } finally {
    sql.close()
  }
})
