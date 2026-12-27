import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import {
  BackupRepository,
  type TripBackup,
} from '../repositories/BackupRepository'
import { packBackup, unpackBackup } from '../adapters/backup-archive'
import { reverseMapFolder } from '../mappers/reverse-mapper'
import { computeMergePlan } from './merge-service'

type AttachmentFiles = Pick<
  AttachmentService,
  'readAttachment' | 'writeAttachment' | 'deleteAttachment'
>

export class BackupService {
  private readonly repository: BackupRepository

  constructor(
    db: ISqliteAdapter,
    private readonly files: AttachmentFiles = new AttachmentService(),
  ) {
    this.repository = new BackupRepository(db)
  }

  async create() {
    return packBackup(
      await this.repository.readTrips(),
      await this.repository.rates.findAll(),
      (path) => this.files.readAttachment(path),
    )
  }

  async restore(
    archive: Uint8Array,
    confirm: (question: string) => boolean,
  ): Promise<number> {
    const { trips, rates, attachments } = await unpackBackup(archive)
    const replacements = new Set<string>()
    const selected: TripBackup[] = []
    for (const data of trips) {
      const local = await this.repository.trips.findWithEverything(data.trip.id)
      if (local) {
        // Changes to bookings and budgets can leave the trip timestamp unchanged.
        const plan = computeMergePlan(reverseMapFolder(data), local)
        const changes = plan.conflictingDays.length
        const detail = changes
          ? `The itineraries differ on ${changes} ${changes === 1 ? 'day' : 'days'}. `
          : ''
        if (
          !confirm(
            `Replace “${local.trip.name}” with the backup? ${detail}You may lose newer changes. Choose Cancel to keep this trip.`,
          )
        )
          continue
        replacements.add(data.trip.id)
      }
      selected.push(data)
    }
    if (!selected.length && trips.length) return 0

    const created: string[] = []
    try {
      const ready: TripBackup[] = []
      for (const data of selected) {
        const files = []
        for (const file of data.booking_attachments) {
          const file_path = await this.stage(
            file.file_path,
            attachments,
            created,
          )
          const thumbnail_path = file.thumbnail_path
            ? await this.stage(file.thumbnail_path, attachments, created)
            : undefined
          files.push({ ...file, file_path, thumbnail_path })
        }
        ready.push({ ...data, booking_attachments: files })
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

  private async stage(
    path: string,
    attachments: Map<string, Uint8Array>,
    created: string[],
  ) {
    const bytes = attachments.get(path)
    if (!bytes) throw new Error('The backup lacks an attachment.')
    let target = path
    try {
      const existing = new Uint8Array(
        await (await this.files.readAttachment(path)).arrayBuffer(),
      )
      if (
        existing.length === bytes.length &&
        bytes.every((byte, i) => existing[i] === byte)
      )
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
    created.push(target)
    return target
  }
}
