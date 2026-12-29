// @vitest-environment node
import type { SQLInputValue } from 'node:sqlite'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { sampleDevice } from '@test/helpers/backup-device'
import { SerialSqlite } from '@/shared/db/SerialSqlite'
import type { SqliteReader } from '@/shared/db/SqliteAdapter'
import { phoneBackupState } from '@/shared/phone-backup'
import { withMapAccess } from '@/domains/map/services/saved-map'
import { forgetMissingTripNotes } from '@/app/phone-trip-notes'

vi.mock('@/shared/phone-backup', () => ({ phoneBackupState: vi.fn() }))

class Notes {
  getItem(key: string): string | null {
    return (this as unknown as Record<string, string>)[key] ?? null
  }
  setItem(key: string, value: string) {
    Object.assign(this, { [key]: value })
  }
  removeItem(key: string) {
    Reflect.deleteProperty(this, key)
  }
}

const sample = 'portugal-sample'
const gone = 'other/é:trip'
const followed = 'shared-' + 'a'.repeat(32)
const keys = [
  'tabiki:saved-map:',
  'tabiki:walks:',
  'tabiki:seen-plan:',
  'trkip:map:viewport:',
]
const cache = (id: string) =>
  'tabiki-map-' +
  encodeURIComponent(id) +
  ':9bfd9d48-449e-49ea-85af-cdedfe482664'
let sql: Awaited<ReturnType<typeof sampleDevice>>['sql']
let tiles: Map<string, Uint8Array>
let notes: Notes
let db: Reader

class Reader extends SerialSqlite {
  filter = (_query: string, rows: Record<string, unknown>[]) => rows
  afterRead?: () => void
  protected assertReady() {
    if (!sql.isOpen) throw new Error('Not open')
  }
  protected run(query: string, values: SQLInputValue[] = []) {
    return Promise.resolve(
      this.filter(query, sql.prepare(query).all(...values)),
    )
  }
  override async transaction<T>(work: (reader: SqliteReader) => Promise<T>) {
    const result = await super.transaction(work)
    this.afterRead?.()
    this.afterRead = undefined
    return result
  }
}

function addTrip(id: string) {
  sql
    .prepare(
      `INSERT INTO trips SELECT ?, format_version, name, start_date, end_date,
    home_currency, status, body, NULL, created_at, updated_at FROM trips WHERE id = ?`,
    )
    .run(id, sample)
}

function mark(id: string) {
  for (const prefix of keys) notes.setItem(prefix + id, id)
  tiles.set(cache(id), new Uint8Array([0, 255, 128]))
}

beforeEach(async () => {
  sql = (await sampleDevice()).sql
  db = new Reader()
  vi.mocked(phoneBackupState).mockResolvedValue({
    wasRestored: false,
    copy: 'possible',
  })
  notes = new Notes()
  tiles = new Map()
  vi.stubGlobal('localStorage', notes)
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('caches', {
    keys: () => Promise.resolve([...tiles.keys()]),
    delete: (name: string) => Promise.resolve(tiles.delete(name)),
  })
  setActivePinia(createPinia())
})
afterEach(() => {
  if (sql.isOpen) sql.close()
  vi.unstubAllGlobals()
})

it('forgets only absent trips, including their walks, view, plan, day and settings', async () => {
  for (let i = 0; i < 21; i++) addTrip('old-' + i)
  sql
    .prepare(
      'INSERT INTO followed_trips (id, link_secret, version, checked_at) VALUES (?, ?, 1, ?)',
    )
    .run(followed, 'sample', '2027-01-01')
  for (const id of [sample, 'old-20', followed, gone]) mark(id)
  const coming = [gone, sample].map((id) => ({
    id,
    slug: id,
    start_date: '2028-01-02',
    end_date: '2028-01-03',
  }))
  notes.setItem('tabiki:coming-trips', JSON.stringify(coming))
  notes.setItem(
    'tabiki:test-day',
    JSON.stringify({
      tripId: gone,
      zone: 'UTC',
      startedAt: Date.now(),
      offset: 0,
    }),
  )
  notes.setItem(
    'trkip:preferences',
    JSON.stringify({
      sheetDetentByTrip: { [sample]: 'full', [gone]: 'half' },
      onboardingDismissedTrips: { [gone]: true, [sample]: true },
      defaultHomeCurrency: 'EUR',
    }),
  )
  notes.setItem('tabiki.lastBackupTrips', gone)
  notes.setItem('trkip:theme', 'dark')
  await forgetMissingTripNotes(db)
  expect(tiles.has(cache(gone))).toBe(false)
  for (const prefix of keys) expect(notes.getItem(prefix + gone)).toBeNull()
  expect(notes.getItem('tabiki:test-day')).toBeNull()
  expect(JSON.parse(notes.getItem('tabiki:coming-trips')!)).toEqual([coming[1]])
  expect(JSON.parse(notes.getItem('trkip:preferences')!)).toMatchObject({
    sheetDetentByTrip: { [sample]: 'full' },
    onboardingDismissedTrips: { [sample]: true },
    defaultHomeCurrency: 'EUR',
  })
  expect(notes.getItem('trkip:preferences')).not.toContain(gone)
  expect(notes.getItem('tabiki.lastBackupTrips')).toBe(gone)
  expect(notes.getItem('trkip:theme')).toBe('dark')
  for (const id of [sample, 'old-20', followed]) {
    for (const prefix of keys) expect(notes.getItem(prefix + id)).toBe(id)
    expect(tiles.get(cache(id))).toEqual(new Uint8Array([0, 255, 128]))
  }
})

it('checks a cache alone even on an empty phone and never opens a missing cache', async () => {
  sql.exec('DELETE FROM trips')
  const unrelated = [
    'other',
    cache(gone).replace('%2F', '%2f'),
    cache('%').replace('%25', '%'),
    cache('ab').replace('ab:', 'ab:temp:'),
    cache(gone).replace(/:.+$/, ':other'),
    cache(gone).replace(/:.+$/, ':' + '-'.repeat(36)),
  ]
  for (const name of [cache(gone), ...unrelated])
    tiles.set(name, new Uint8Array([1]))
  notes.setItem('tabiki:seen-plan:only', 'old')
  await forgetMissingTripNotes(db)
  expect([...tiles.keys()]).toEqual(unrelated)
  expect(notes.getItem('tabiki:seen-plan:only')).toBeNull()
})

it('leaves a busy map for another start and preserves a reimport under the lock', async () => {
  mark(gone)
  await withMapAccess(gone, () => forgetMissingTripNotes(db))
  expect(tiles.has(cache(gone))).toBe(true)
  db.afterRead = () => addTrip(gone)
  await forgetMissingTripNotes(db)
  expect(tiles.has(cache(gone))).toBe(true)
  sql.prepare('DELETE FROM trips WHERE id=?').run(gone)
  await forgetMissingTripNotes(db)
  expect(tiles.has(cache(gone))).toBe(false)
})

it('preserves a replacement test day written while the trip list loads', async () => {
  const stamp = { zone: 'UTC', startedAt: Date.now(), offset: 0 }
  const live = JSON.stringify({ ...stamp, tripId: sample })
  notes.setItem('tabiki:test-day', JSON.stringify({ ...stamp, tripId: gone }))
  db.afterRead = () => notes.setItem('tabiki:test-day', live)
  await forgetMissingTripNotes(db)
  expect(notes.getItem('tabiki:test-day')).toBe(live)
})

it('leaves a new test day and the attached ticket alone when the last read fails', async () => {
  mark(gone)
  const day = JSON.stringify({
    tripId: sample,
    zone: 'UTC',
    startedAt: Date.now(),
    offset: 0,
  })
  notes.setItem('tabiki:test-day', day)
  db.filter = (query, rows) => (query.startsWith('SELECT EXISTS') ? [] : rows)
  await forgetMissingTripNotes(db)
  expect(tiles.has(cache(gone))).toBe(true)
  db.filter = (_query, rows) => rows
  await forgetMissingTripNotes(db)
  expect(tiles.has(cache(gone))).toBe(false)
  expect(notes.getItem('tabiki:test-day')).toBe(day)
  expect(sql.prepare('SELECT id FROM booking_attachments').all()).toEqual([
    { id: 'file' },
  ])
})

it.each([
  'restore',
  'unknown',
  'closed',
  'table',
  'short',
  'duplicate',
  'invalid',
  'count',
  'read',
])('preserves all notes when a read is uncertain (%s)', async (fault) => {
  mark(gone)
  mark(sample)
  const before = JSON.stringify(notes)
  if (fault === 'restore')
    vi.mocked(phoneBackupState).mockResolvedValue({
      wasRestored: true,
      copy: 'possible',
    })
  if (fault === 'unknown')
    vi.mocked(phoneBackupState).mockRejectedValue(new Error('Try again'))
  if (fault === 'closed') sql.close()
  if (fault === 'table') sql.exec('DROP TABLE followed_trips')
  db.filter = (query, rows) => {
    if (!/SELECT/i.test(query)) return rows
    if (fault === 'read') throw new Error('Read failed')
    if (/count/i.test(query)) return fault === 'count' ? [] : rows
    if (fault === 'short') return rows.slice(0, -1)
    if (fault === 'invalid') return rows.map(() => ({ id: null }))
    if (fault === 'duplicate') return rows.map(() => rows[0])
    return rows
  }
  await forgetMissingTripNotes(db)
  expect(JSON.stringify(notes)).toBe(before)
  expect([...tiles.keys()]).toEqual([cache(gone), cache(sample)])
})
