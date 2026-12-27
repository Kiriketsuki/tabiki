import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'
import type { TripBackup } from '../repositories/BackupRepository'
import { ExportService } from '../services/export-service'

interface Manifest {
  version: number
  trips: string[]
  checksums: Record<string, string>
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('The backup is incomplete or invalid.')
}

function safeName(name: string) {
  check(
    typeof name === 'string' &&
      name &&
      name !== '.' &&
      name !== '..' &&
      !/[\\/\0]/.test(name),
  )
}

function checkTrip(data: TripBackup, id: string) {
  safeName(id)
  check(
    data.trip.id === id &&
      data.trip.slug === id &&
      typeof data.trip.name === 'string',
  )
  const days = new Set(data.days.map((day) => day.id))
  const bookings = new Set(data.bookings.map((booking) => booking.id))
  const items = new Set(data.items.map((item) => item.id))
  for (const rows of [
    data.days,
    data.destinations,
    data.bookings,
    data.pins,
    data.routes,
  ]) {
    check(rows.every((row) => row.id && row.trip_id === id))
  }
  check(data.items.every((item) => item.id && days.has(item.day_id)))
  check(data.pins.every((pin) => pin.day_id === null || days.has(pin.day_id)))
  check(
    data.routes.every(
      (route) =>
        items.has(route.from_item_id) &&
        items.has(route.to_item_id) &&
        days.has(route.from_day_id) &&
        days.has(route.to_day_id),
    ),
  )
  check(
    data.booking_links.every(
      (link) => bookings.has(link.booking_id) && items.has(link.item_id),
    ),
  )
  check(data.overrides.every((row) => bookings.has(row.booking_id)))
  check(data.tags.every((tag) => typeof tag === 'string'))
  if (data.budget_plan)
    check(
      data.budget_plan.trip_id === id && Array.isArray(data.budget_categories),
    )
  for (const category of data.budget_categories ?? [])
    check(category.plan_id === data.budget_plan?.id)
  for (const file of data.booking_attachments) {
    check(bookings.has(file.booking_id) && file.file_path)
    safeName(file.booking_id)
    for (const path of [file.file_path, file.thumbnail_path]) {
      if (path == null) continue
      check(path.startsWith(file.booking_id + '/'))
      safeName(path.slice(file.booking_id.length + 1))
    }
  }
}

async function digest(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    bytes as Uint8Array<ArrayBuffer>,
  )
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

export async function packBackup(
  trips: TripBackup[],
  rates: PersistedExchangeRateCache[],
  read: (path: string) => Promise<Blob>,
) {
  const files: Record<string, Uint8Array> = {}
  const manifest: Manifest = { version: 1, trips: [], checksums: {} }
  async function add(name: string, bytes: Uint8Array) {
    manifest.checksums[name] = await digest(bytes)
    files[name] = bytes
  }
  await add('rates.json', strToU8(JSON.stringify(rates)))
  for (const data of trips) {
    const id = data.trip.id
    checkTrip(data, id)
    manifest.trips.push(id)
    const folder = id + '.trkip/'
    const result = await new ExportService(() =>
      Promise.resolve(data),
    ).exportTrip(id)
    for (const [name, content] of result.files)
      files[folder + name] = strToU8(content)
    // The readable export regenerates IDs and omits routes, overrides and timestamps.
    await add(folder + 'records.json', strToU8(JSON.stringify(data, null, 2)))
    for (const file of data.booking_attachments) {
      for (const path of [file.file_path, file.thumbnail_path]) {
        if (!path) continue
        const blob = await read(path)
        if (path === file.file_path) check(blob.size === file.size_bytes)
        await add(
          folder + 'attachments/' + path,
          new Uint8Array(await blob.arrayBuffer()),
        )
      }
    }
  }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  // Store files directly. Photos and PDFs usually have their own compression.
  return zipSync(files, { level: 0 })
}

export async function unpackBackup(archive: Uint8Array) {
  let remaining = archive.length
  const files = unzipSync(archive, {
    filter(entry) {
      remaining -= entry.originalSize
      check(
        remaining >= 0 &&
          entry.compression === 0 &&
          entry.size === entry.originalSize,
      )
      return true
    },
  })
  const manifest: Manifest = JSON.parse(strFromU8(files['manifest.json']))
  if (manifest.version !== 1)
    throw new Error('This backup version needs a different version of Tabiki.')
  check(
    Array.isArray(manifest.trips) &&
      new Set(manifest.trips).size === manifest.trips.length,
  )
  async function verified(name: string) {
    const bytes = files[name]
    check(bytes && (await digest(bytes)) === manifest.checksums[name])
    return bytes
  }
  const rates: PersistedExchangeRateCache[] = JSON.parse(
    strFromU8(await verified('rates.json')),
  )
  check(Array.isArray(rates))
  const trips: TripBackup[] = []
  const attachments = new Map<string, Uint8Array>()
  for (const id of manifest.trips) {
    const folder = id + '.trkip/'
    const data: TripBackup = JSON.parse(
      strFromU8(await verified(folder + 'records.json')),
    )
    checkTrip(data, id)
    for (const file of data.booking_attachments) {
      for (const path of [file.file_path, file.thumbnail_path]) {
        if (!path) continue
        const bytes = await verified(folder + 'attachments/' + path)
        if (path === file.file_path) check(bytes.length === file.size_bytes)
        attachments.set(path, bytes)
      }
    }
    trips.push(data)
  }
  return { trips, rates, attachments }
}
