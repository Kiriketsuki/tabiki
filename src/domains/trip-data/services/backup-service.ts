import {
  cleanAttachments,
  withAttachmentAccess,
} from '@/domains/booking/services/attachment-cleanup'
import { BookingAttachmentRepository } from '@/domains/booking/repositories/BookingAttachmentRepository'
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
import {
  rateQuestion,
  replacementQuestion,
  type RestoreQuestion,
} from './backup-comparison'

type AttachmentFiles = Pick<
  AttachmentService,
  | 'readAttachment'
  | 'writeAttachment'
  | 'deleteAttachment'
  | 'listAttachmentPaths'
>

async function matches(file: Blob, bytes: Uint8Array) {
  if (file.size !== bytes.length) return false
  const existing = new Uint8Array(await file.arrayBuffer())
  return bytes.every((byte, i) => existing[i] === byte)
}

export class BackupService {
  private readonly repository: BackupRepository

  constructor(
    private readonly db: ISqliteAdapter,
    private readonly files: AttachmentFiles = new AttachmentService(),
  ) {
    this.repository = new BackupRepository(db)
  }

  async create(
    skipped?: (name: string) => void,
    skippedTrip?: (name: string) => void,
  ) {
    return withAttachmentAccess(async () =>
      packBackup(
        await this.repository.readTrips(undefined, (name) =>
          skippedTrip?.(name),
        ),
        await this.repository.rates.findAll(),
        (path) => this.files.readAttachment(path),
        skipped,
        skippedTrip,
      ),
    )
  }

  // Before a deletion, a partial copy could be the only one left.
  async createForTrip(id: string) {
    return withAttachmentAccess(async () => {
      const trips = await this.repository.readTrips(new Set([id]))
      let missing = false
      const archive = await packBackup(
        trips,
        [],
        (path) => this.files.readAttachment(path),
        () => {
          missing = true
        },
      )
      if (missing) throw new Error('A file is missing from the backup.')
      return archive
    })
  }

  async restore(
    archive: Uint8Array,
    confirm: (question: RestoreQuestion) => boolean | Promise<boolean>,
    skipped?: (name: string) => void,
  ): Promise<number | 'identical'> {
    try {
      return await withAttachmentAccess(async () =>
        this.restoreTrips(await unpackBackup(archive), confirm, skipped),
      )
    } finally {
      // Staged files can be discarded only after the transaction has settled.
      await cleanAttachments(this.db, { files: this.files })
    }
  }

  private async restoreTrips(
    { trips, rates, attachments }: Awaited<ReturnType<typeof unpackBackup>>,
    confirm: (question: RestoreQuestion) => boolean | Promise<boolean>,
    skipped?: (name: string) => void,
  ): Promise<number | 'identical'> {
    const replacements = new Set<string>()
    const selected: TripBackup[] = []
    const conflicts = []
    const existing = await this.repository.readTrips(
      new Set(trips.map((data) => data.trip.id)),
    )
    const byId = new Map(existing.map((data) => [data.trip.id, data]))
    for (const data of trips) {
      const local = byId.get(data.trip.id)
      if (local) {
        const question = replacementQuestion(
          local,
          data,
          await this.changedFiles(local, data, attachments),
        )
        if (!question) continue
        conflicts.push({ data, question })
      } else {
        selected.push(data)
      }
    }
    for (const [index, { data, question }] of conflicts.entries()) {
      const replace = await confirm({
        kind: 'trip',
        ...question,
        position: index + 1,
        total: conflicts.length,
      })
      if (replace) {
        replacements.add(data.trip.id)
        selected.push(data)
      }
    }
    if (!selected.length && conflicts.length) return 0
    const rateChange = rateQuestion(
      await this.repository.rates.findAll(),
      rates,
    )
    const restoreRates = !rateChange || (await confirm(rateChange))
    if (!selected.length && trips.length) {
      if (rateChange && restoreRates)
        await this.repository.restore([], replacements, rates)
      return 'identical'
    }

    const keep = await new BookingAttachmentRepository(
      this.db,
    ).referencedPaths()
    const ready: TripBackup[] = []
    for (const data of selected) {
      ready.push(
        await copyAttachments(
          data,
          (path) => this.stage(path, attachments, keep),
          skipped,
        ),
      )
    }
    await this.repository.restore(
      ready,
      replacements,
      restoreRates ? rates : [],
    )
    return ready.length
  }

  private async changedFiles(
    local: TripBackup,
    incoming: TripBackup,
    attachments: Map<string, Uint8Array>,
  ) {
    const existing = new Map(
      local.booking_attachments.map((file) => [file.id, file]),
    )
    const changed = new Set<string>()
    for (const file of incoming.booking_attachments) {
      const current = existing.get(file.id)
      if (
        !current ||
        current.file_path !== file.file_path ||
        current.thumbnail_path !== file.thumbnail_path
      )
        continue
      for (const path of [file.file_path, file.thumbnail_path]) {
        if (!path) continue
        const bytes = attachments.get(path)
        try {
          if (
            bytes &&
            (await matches(await this.files.readAttachment(path), bytes))
          )
            continue
        } catch {
          // A missing or unreadable local file also differs from the backup.
        }
        changed.add(file.id)
        break
      }
    }
    return changed
  }

  private async stage(
    path: string,
    attachments: Map<string, Uint8Array>,
    keep: Set<string>,
  ) {
    const bytes = attachments.get(path)
    if (!bytes) throw new Error('The backup lacks an attachment.')
    let target = path
    try {
      if (await matches(await this.files.readAttachment(path), bytes))
        return path
      target = freshPath(path)
    } catch (error) {
      // Preserve a missing file's path as well. A failed restore must not
      // change what a row in the old trip opens.
      if (
        keep.has(path) ||
        !(error instanceof DOMException && error.name === 'NotFoundError')
      )
        target = freshPath(path)
    }
    await this.files.writeAttachment(
      target,
      new Blob([bytes as Uint8Array<ArrayBuffer>]),
    )
    if ((await this.files.readAttachment(target)).size !== bytes.length) {
      throw new Error('The file size changed during restore.')
    }
    return target
  }
}

function freshPath(path: string) {
  const [folder, name] = path.split('/')
  return `${folder}/${crypto.randomUUID()}-${name}`
}
