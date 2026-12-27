import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import {
  BackupRepository,
  type TripBackup,
} from '../repositories/BackupRepository'
import {
  copyAttachments,
  packBackup,
  unpackBackup,
} from '../adapters/backup-archive'
import { reverseMapFolder } from '../mappers/reverse-mapper'
import { computeMergePlan } from './merge-service'

type AttachmentFiles = Pick<
  AttachmentService,
  'readAttachment' | 'writeAttachment' | 'deleteAttachment'
>

function replaceQuestion(local: TripBackup, incoming: TripBackup) {
  const plan = computeMergePlan(reverseMapFolder(incoming), local)
  const dates = new Set(incoming.days.map((day) => day.date))
  const stops = new Set(incoming.items.map((item) => item.id))
  const bookings = new Set(incoming.bookings.map((booking) => booking.id))
  const losses = [
    [
      'day',
      local.days
        .filter((day) => !dates.has(day.date))
        .map((day) => day.title || day.date),
    ],
    [
      'stop',
      local.items
        .filter((item) => !stops.has(item.id))
        .map((item) => item.name),
    ],
    [
      'booking',
      local.bookings
        .filter((booking) => !bookings.has(booking.id))
        .map((booking) => booking.name),
    ],
  ] as const
  const lines = [
    'Replace the trip on this device?',
    `Device: “${local.trip.name}” (changed ${local.trip.updated_at})`,
    `Backup: “${incoming.trip.name}” (changed ${incoming.trip.updated_at})`,
  ]
  for (const [kind, names] of losses) {
    if (names.length)
      lines.push(
        `You will lose ${names.length} ${kind}${names.length === 1 ? '' : 's'}: ${names.join(', ')}.`,
      )
  }
  if (plan.conflictingDays.length)
    lines.push(
      `The itinerary changes on ${plan.conflictingDays.map((day) => day.date).join(', ')}.`,
    )
  lines.push(
    'You may lose newer changes. Choose Cancel to keep the trip on this device.',
  )
  return lines.join('\n')
}

async function matches(file: Blob, bytes: Uint8Array) {
  if (file.size !== bytes.length) return false
  const existing = new Uint8Array(await file.arrayBuffer())
  return bytes.every((byte, i) => existing[i] === byte)
}

export class BackupService {
  private readonly repository: BackupRepository

  constructor(
    db: ISqliteAdapter,
    private readonly files: AttachmentFiles = new AttachmentService(),
  ) {
    this.repository = new BackupRepository(db)
  }

  async create(skipped?: (name: string) => void) {
    return packBackup(
      await this.repository.readTrips(),
      await this.repository.rates.findAll(),
      (path) => this.files.readAttachment(path),
      skipped,
    )
  }

  async restore(
    archive: Uint8Array,
    confirm: (question: string) => boolean,
    skipped?: (name: string) => void,
  ): Promise<number> {
    const { trips, rates, attachments } = await unpackBackup(archive)
    const replacements = new Set<string>()
    const selected: TripBackup[] = []
    const existing = await this.repository.readTrips(
      new Set(trips.map((data) => data.trip.id)),
    )
    const byId = new Map(existing.map((data) => [data.trip.id, data]))
    for (const data of trips) {
      const local = byId.get(data.trip.id)
      if (local) {
        // Changes to bookings and budgets can leave the trip timestamp unchanged.
        if (
          JSON.stringify(data) === JSON.stringify(local) &&
          (await this.filesMatch(data, attachments))
        )
          continue
        if (!confirm(replaceQuestion(local, data))) continue
        replacements.add(data.trip.id)
      }
      selected.push(data)
    }
    if (!selected.length && trips.length) return 0

    const created: string[] = []
    try {
      const ready: TripBackup[] = []
      for (const data of selected) {
        ready.push(
          await copyAttachments(
            data,
            (path) => this.stage(path, attachments, created),
            skipped,
          ),
        )
      }
      await this.repository.restore(ready, replacements, rates)
      return ready.length
    } catch (error) {
      await Promise.allSettled(
        created.map((path) => this.files.deleteAttachment(path)),
      )
      throw error
    }
  }

  private async filesMatch(
    data: TripBackup,
    attachments: Map<string, Uint8Array>,
  ) {
    try {
      for (const file of data.booking_attachments) {
        for (const path of [file.file_path, file.thumbnail_path]) {
          if (!path) continue
          const bytes = attachments.get(path)
          if (
            !bytes ||
            !(await matches(await this.files.readAttachment(path), bytes))
          )
            return false
        }
      }
      return true
    } catch {
      return false
    }
  }

  private async stage(
    path: string,
    attachments: Map<string, Uint8Array>,
    created: string[],
  ) {
    const bytes = attachments.get(path)
    if (!bytes) throw new Error('The backup lacks an attachment.')
    let target = path
    try {
      if (await matches(await this.files.readAttachment(path), bytes))
        return path
      // Preserve the old file until the database accepts the entire restore.
      const [folder, name] = path.split('/')
      target = `${folder}/${crypto.randomUUID()}-${name}`
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError'))
        throw error
    }
    await this.files.writeAttachment(
      target,
      new Blob([bytes as Uint8Array<ArrayBuffer>]),
    )
    try {
      if ((await this.files.readAttachment(target)).size !== bytes.length) {
        throw new Error('The file size changed during restore.')
      }
    } catch (error) {
      await this.files.deleteAttachment(target)
      throw error
    }
    created.push(target)
    return target
  }
}
