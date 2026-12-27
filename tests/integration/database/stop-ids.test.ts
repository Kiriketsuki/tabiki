// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { device } from '@test/helpers/backup-device'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { ExportService } from '@/domains/trip-data/services/export-service'
import {
  applyMergePlan,
  computeMergePlan,
} from '@/domains/trip-data/services/merge-service'
import {
  generateItemId,
  parseFolder,
  serializeFolder,
  FORMAT_VERSION,
} from '@/lib/trkip-format'

const slug = 'portugal-sample'
const date = '2027-05-10'

async function importStops(ids: string[]) {
  const source = await device()
  const files = serializeFolder({
    trip: {
      type: 'trip',
      format_version: FORMAT_VERSION,
      slug,
      name: 'Portugal Sample',
      start_date: date,
      end_date: date,
      home_currency: 'SGD',
      status: 'planning',
      destinations: [
        { name: 'Lisbon', lat: 38.7223, lng: -9.1393, country: 'PT' },
      ],
      body: '',
    },
    days: [
      {
        type: 'day',
        format_version: FORMAT_VERSION,
        trip: slug,
        date,
        day_number: 1,
        body: '',
        items: ids.map((id) => ({ id, type: 'activity', name: 'Lisbon walk' })),
      },
    ],
  })
  const result = await new ImportService(
    source.db,
    () => Promise.resolve(null),
    () => Promise.resolve(false),
  ).importTrip(files)
  expect(result.status).toBe('success')
  expect(source.records().items.map((row) => row.id)).toEqual([...ids].sort())
  return source
}

it('imports all 200 stops with the same name and controlled random bytes', async () => {
  // Two alternating base-32 digits encode a different counter on each draw.
  let draw = 0
  const random = vi
    .spyOn(crypto, 'getRandomValues')
    .mockImplementation((bytes) => {
      if (!(bytes instanceof Uint8Array)) throw new Error('Expected bytes')
      for (let i = 0; i < bytes.length; i += 2) {
        bytes[i] = draw & 31
        bytes[i + 1] = draw >>> 5
      }
      draw++
      return bytes
    })
  try {
    const ids = Array.from({ length: 200 }, () => generateItemId('Lisbon walk'))
    expect(random).toHaveBeenCalled()
    expect(new Set(ids).size).toBe(200)
    await importStops(ids)
  } finally {
    random.mockRestore()
  }
})

it('preserves short stop IDs through import, export, merge and backup', async () => {
  const id = 'lisbon-walk-a1b2'
  const source = await importStops([id])
  const existing = await new TripRepository(source.db).findWithEverything(slug)
  if (!existing) throw new Error('Missing trip')
  const exported = await new ExportService(() =>
    Promise.resolve(existing),
  ).exportTrip(slug)
  const folder = parseFolder(new Map(exported.files)).data
  if (!folder) throw new Error('Missing export')
  expect(folder.days[0].items[0].id).toBe(id)
  const incoming = { ...folder, days: [{ ...folder.days[0], title: 'Lisbon' }] }
  const plan = computeMergePlan(incoming, existing)
  expect(plan.conflictingDays).toHaveLength(1)
  await applyMergePlan(plan, new Map([[date, 'take-incoming']]), source.db)
  expect(source.records().items[0].id).toBe(id)
  const target = await device()
  await target.backup.restore(await source.backup.create(), () => false)
  expect(target.records().items[0].id).toBe(id)
})
