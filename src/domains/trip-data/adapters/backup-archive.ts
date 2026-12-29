import { toStoredPoint } from '@/shared/point'
import { isValidDate } from '@/lib/trkip-format/validator/utils'
import { isStorageFull } from '@/shared/db/storage-full'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { PersistedExchangeRateCache } from '@/domains/budget/models/persisted'
import type { TripBackup } from '../repositories/BackupRepository'
import { ExportService } from '../services/export-service'
import { isBackupLink, linksToRestore, type BackupLink } from './backup-links'
import { BackupError, check, readRates, readRecords } from './backup-records'

export { BackupError }
export class NoTripsToBackUp extends BackupError {}

const LINKS_FILE = 'links.json'

/** The names of the trips and files that the device could not read for the backup. */
export interface LeftOut {
  readonly trips: readonly string[]
  readonly files: readonly string[]
}

interface Manifest {
  version: number
  trips: string[]
  checksums: Record<string, string>
  /** A backup of an older version does not say what is missing. */
  left_out?: LeftOut
}

const isNames = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((name) => typeof name === 'string')

// Keep file references only when the copy succeeds. A thumbnail is optional.
export async function copyAttachments(
  data: TripBackup,
  copy: (path: string, size?: number) => Promise<string>,
  skipped?: (name: string) => void,
): Promise<TripBackup> {
  const files = []
  for (const file of data.booking_attachments) {
    let file_path: string
    try {
      file_path = await copy(file.file_path, file.size_bytes)
    } catch (error) {
      if (isStorageFull(error)) throw error
      skipped?.(file.filename)
      continue
    }
    let thumbnail_path: string | undefined
    if (file.thumbnail_path) {
      try {
        thumbnail_path = await copy(file.thumbnail_path)
      } catch (error) {
        if (isStorageFull(error)) throw error
        skipped?.(file.thumbnail_path.split('/').at(-1) ?? file.filename)
      }
    }
    files.push({ ...file, file_path, thumbnail_path })
  }
  return { ...data, booking_attachments: files }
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
  check(data.trip.id === id && data.trip.slug === id)
  if (
    !isValidDate(data.trip.start_date) ||
    !isValidDate(data.trip.end_date) ||
    data.days.some(({ date }) => date !== '' && !isValidDate(date))
  ) {
    throw new BackupError(
      'A trip in this backup has a wrong date. Nothing changed on this device.',
    )
  }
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

export async function digest(bytes: Uint8Array | ArrayBuffer) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    bytes as Uint8Array<ArrayBuffer> | ArrayBuffer,
  )
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

async function packTrip(
  trip: TripBackup,
  read: (path: string) => Promise<Blob>,
  skipped?: (name: string) => void,
) {
  const files: Record<string, Uint8Array> = {}
  const checksums: Record<string, string> = {}
  async function add(name: string, bytes: Uint8Array) {
    checksums[name] = await digest(bytes)
    files[name] = bytes
  }
  const id = trip.trip.id
  checkTrip(trip, id)
  const folder = id + '.trkip/'
  const data = await copyAttachments(
    trip,
    async (path, size) => {
      const bytes = new Uint8Array(await (await read(path)).arrayBuffer())
      if (size !== undefined) check(bytes.length === size)
      await add(folder + 'attachments/' + path, bytes)
      return path
    },
    skipped,
  )
  const result = await new ExportService(() =>
    Promise.resolve({ ...data, booking_budget_overrides: data.overrides }),
  ).exportTrip(id)
  for (const [name, content] of result.files)
    files[folder + name] = strToU8(content)
  // The readable export makes new IDs. It has no routes and no timestamps.
  // An older version needs the coordinates of each destination in the records.
  const records = {
    ...data,
    destinations: data.destinations.map((destination) => ({
      ...destination,
      ...toStoredPoint(destination),
    })),
  }
  await add(folder + 'records.json', strToU8(JSON.stringify(records, null, 2)))
  const saved = new Set(data.booking_attachments.map((file) => file.id))
  const leftOut = trip.booking_attachments
    .filter((file) => !saved.has(file.id))
    .map((file) => file.filename)
  return { files, checksums, leftOut }
}

export async function packBackup(
  trips: TripBackup[],
  rates: PersistedExchangeRateCache[],
  read: (path: string) => Promise<Blob>,
  skipped?: (name: string) => void,
  skippedTrip?: (name: string) => void,
  linksOf: (saved: readonly string[]) => readonly BackupLink[] = () => [],
  /** Gets each trip that is in the backup with all of its files. */
  complete?: (trip: TripBackup['trip']) => void,
  /** The names of the trips that the database could not read. */
  unread: readonly string[] = [],
) {
  if (!trips.length) throw new NoTripsToBackUp('There are no trips to back up.')
  const files: Record<string, Uint8Array> = {
    'rates.json': strToU8(JSON.stringify(rates)),
  }
  const manifest: Manifest = {
    version: 1,
    trips: [],
    checksums: { 'rates.json': await digest(files['rates.json']) },
  }
  const leftOut = { trips: [...unread], files: [] as string[] }
  for (const trip of trips) {
    try {
      // Publish the folder only after both the readable export and the records succeed.
      let isComplete = true
      const packed = await packTrip(trip, read, (name) => {
        isComplete = false
        skipped?.(name)
      })
      Object.assign(files, packed.files)
      Object.assign(manifest.checksums, packed.checksums)
      manifest.trips.push(trip.trip.id)
      leftOut.files.push(...packed.leftOut)
      if (isComplete) complete?.(trip.trip)
    } catch {
      leftOut.trips.push(trip.trip.name)
      skippedTrip?.(trip.trip.name)
    }
  }
  if (!manifest.trips.length)
    throw new BackupError('Tabiki could not back up any trips.')
  // An older version of Tabiki does not know this file and restores the rest.
  const links = linksOf(manifest.trips)
  if (links.length) {
    files[LINKS_FILE] = strToU8(JSON.stringify(links))
    manifest.checksums[LINKS_FILE] = await digest(files[LINKS_FILE])
  }
  files['manifest.json'] = strToU8(
    JSON.stringify({ ...manifest, left_out: leftOut }, null, 2),
  )
  // Store files directly. Photos and PDFs usually have their own compression.
  return zipSync(files, { level: 0 })
}

export async function unpackBackup(archive: Uint8Array) {
  try {
    return await readArchive(archive)
  } catch (error) {
    if (error instanceof BackupError) throw error
    throw new BackupError()
  }
}

async function readArchive(archive: Uint8Array) {
  // Allow ZIP tools to compress the backup, with a bound on extra memory.
  let remaining = archive.length + 256 * 1024 * 1024
  const names = new Set<string>()
  const files = unzipSync(archive, {
    filter(entry) {
      if (entry.name.endsWith('/') || entry.name.startsWith('__MACOSX/'))
        return false
      for (const part of entry.name.split('/')) safeName(part)
      check(!names.has(entry.name))
      names.add(entry.name)
      remaining -= entry.originalSize
      check(
        remaining >= 0 &&
          (entry.compression === 8 ||
            (entry.compression === 0 && entry.size === entry.originalSize)),
      )
      return true
    },
  })
  const manifests = Object.keys(files).filter((name) =>
    /^(?:[^/]+\/)?manifest\.json$/.test(name),
  )
  check(manifests.length === 1)
  const root = manifests[0].slice(0, -'manifest.json'.length)
  const manifest: Manifest = JSON.parse(strFromU8(files[manifests[0]]))
  check(Number.isInteger(manifest.version))
  if (manifest.version !== 1)
    throw new BackupError(
      'This backup needs a different version of Tabiki. Nothing changed on this device.',
    )
  check(
    isNames(manifest.trips) &&
      new Set(manifest.trips).size === manifest.trips.length,
  )
  const leftOut = manifest.left_out
  check(!leftOut || (isNames(leftOut.trips) && isNames(leftOut.files)))
  async function verified(name: string) {
    const bytes = files[root + name]
    check(bytes && (await digest(bytes)) === manifest.checksums[name])
    return bytes
  }
  const rates = readRates(JSON.parse(strFromU8(await verified('rates.json'))))
  // A backup of an older version, or of trips without a link, has no such file.
  const links: unknown =
    LINKS_FILE in manifest.checksums
      ? JSON.parse(strFromU8(await verified(LINKS_FILE)))
      : []
  check(Array.isArray(links) && links.every(isBackupLink))
  const trips: TripBackup[] = []
  const attachments = new Map<string, Uint8Array>()
  const hashes = new Map<string, string>()
  for (const id of manifest.trips) {
    const folder = id + '.trkip/'
    const data = readRecords(
      JSON.parse(strFromU8(await verified(folder + 'records.json'))),
    )
    checkTrip(data, id)
    for (const file of data.booking_attachments) {
      for (const path of [file.file_path, file.thumbnail_path]) {
        if (!path) continue
        const name = folder + 'attachments/' + path
        const bytes = await verified(name)
        if (path === file.file_path) check(bytes.length === file.size_bytes)
        attachments.set(path, bytes)
        hashes.set(path, manifest.checksums[name])
      }
    }
    trips.push(data)
  }
  return {
    trips,
    rates,
    links: linksToRestore(links),
    attachments,
    hashes,
    leftOut,
  }
}
