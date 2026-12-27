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
import { replacementQuestion, type RestoreQuestion } from './backup-comparison'
import {
  isSameState,
  readState,
  requireNoTestDay,
  requireSameTrips,
  TripChangedError,
  type TripState,
} from './restore-check'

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

type UnpackedBackup = Awaited<ReturnType<typeof unpackBackup>>
type Confirm = (question: RestoreQuestion) => boolean | Promise<boolean>

/** The answers so far. A trip that the person replaces has the state that they saw. */
interface Answers {
  readonly keep: Set<string>
  readonly replace: Map<string, TripState>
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
    confirm: Confirm,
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
    archive: UnpackedBackup,
    confirm: Confirm,
    skipped?: (name: string) => void,
  ): Promise<number | 'identical'> {
    const answers: Answers = { keep: new Set(), replace: new Map() }
    for (;;) {
      const added = await this.askAboutTrips(archive, answers, confirm)
      try {
        return await this.writeTrips(archive, answers, added, skipped)
      } catch (error) {
        // Nothing changed so far. Only the trips with a new state get a question.
        if (!(error instanceof TripChangedError)) throw error
      }
    }
  }

  /**
   * Asks about each trip that differs from the backup. An answer stays as long as
   * the trip stays the same. "Keep my trip" always stays, because it loses nothing.
   *
   * @returns The trips of the backup that the device does not have.
   */
  private async askAboutTrips(
    { trips, attachments }: UnpackedBackup,
    { keep, replace }: Answers,
    confirm: Confirm,
  ): Promise<Set<string>> {
    const open = trips.filter((data) => !keep.has(data.trip.id))
    const existing = await this.repository.readTrips(
      new Set(open.map((data) => data.trip.id)),
    )
    const byId = new Map(existing.map((data) => [data.trip.id, data]))
    const added = new Set<string>()
    const conflicts = []
    for (const data of open) {
      const { id } = data.trip
      const local = byId.get(id)
      const seen = replace.get(id)
      replace.delete(id)
      if (!local) {
        added.add(id)
        continue
      }
      const state = await readState(local, this.files)
      if (seen && isSameState(seen, state)) {
        replace.set(id, state)
        continue
      }
      const question = replacementQuestion(
        local,
        data,
        await this.changedFiles(local, data, attachments),
      )
      if (question) conflicts.push({ id, state, question, isRepeat: !!seen })
    }
    await requireNoTestDay(
      this.db,
      conflicts.map(({ state }) => state.trip),
    )
    for (const [index, conflict] of conflicts.entries()) {
      const { id, state, question, isRepeat } = conflict
      const isAgreed = await confirm({
        ...question,
        isRepeat,
        position: index + 1,
        total: conflicts.length,
      })
      if (isAgreed) replace.set(id, state)
      else keep.add(id)
    }
    return added
  }

  private async writeTrips(
    { trips, rates, attachments }: UnpackedBackup,
    { keep, replace }: Answers,
    added: ReadonlySet<string>,
    skipped?: (name: string) => void,
  ): Promise<number | 'identical'> {
    const selected = trips.filter(
      ({ trip }) => replace.has(trip.id) || added.has(trip.id),
    )
    if (!selected.length) {
      // Rates belong to the device. The database keeps the newer rate per pair.
      if (rates.length) await this.repository.restore([], new Set(), rates)
      return trips.length > 0 && keep.size === 0 ? 'identical' : 0
    }

    // This restore holds the lock for the files, so they cannot change after this.
    for (const seen of replace.values()) {
      const now = await readState(seen.trip, this.files)
      if (!isSameState(seen, now)) {
        throw new TripChangedError('A file changed during the restore.')
      }
    }

    const kept = await new BookingAttachmentRepository(
      this.db,
    ).referencedPaths()
    const names: string[] = []
    const ready: TripBackup[] = []
    for (const data of selected) {
      ready.push(
        await copyAttachments(
          data,
          (path) => this.stage(path, attachments, kept),
          (name) => names.push(name),
        ),
      )
    }
    await this.repository.restore(
      ready,
      new Set(replace.keys()),
      rates,
      requireSameTrips(replace, added),
    )
    for (const name of names) skipped?.(name)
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
      if (!current) continue
      for (const field of ['file_path', 'thumbnail_path'] as const) {
        const onDevice = current[field]
        const inBackup = file[field]
        if (!onDevice && !inBackup) continue
        const bytes = inBackup && attachments.get(inBackup)
        try {
          if (
            onDevice &&
            bytes &&
            (await matches(await this.files.readAttachment(onDevice), bytes))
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
