import { isUntouchedExample } from '@/domains/trip/example-trip'
import { recordFault } from '@/shared/report-log'
import { TestDayOpenError } from './test-day-open-error'
import {
  cleanAttachments,
  withAttachmentAccess,
} from '@/domains/booking/services/attachment-cleanup'
import { BookingAttachmentRepository } from '@/domains/booking/repositories/BookingAttachmentRepository'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import {
  BackupRepository,
  type TripBackup,
} from '../repositories/BackupRepository'
import {
  BackupError,
  NoTripsToBackUp,
  copyAttachments,
  packBackup,
  unpackBackup,
} from '../adapters/backup-archive'
import {
  backupTurns,
  keepContents,
  type SavedTrip,
} from '../adapters/backup-file'
import { linksForBackup, linkStateOf } from '../adapters/backup-links'
import { amountsOf, type Moved } from './moved-amounts'
import { BackupFiles } from './backup-files'
import { readRealTrips } from './test-day-check'
import { replacementQuestion, type RestoreQuestion } from './backup-comparison'
import {
  hashOf,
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

interface OpenBackup extends Awaited<ReturnType<typeof unpackBackup>> {
  readonly files: BackupFiles
}
const OLD_BACKUP =
  'This backup is from an older version of Tabiki. Nothing changed on this device. Reload Tabiki in the browser, save a new backup there and open it here.'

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
    return withAttachmentAccess(async () => {
      const unread: string[] = []
      const all = await readRealTrips(this.db, () =>
        this.repository.readTrips(undefined, (name) => {
          unread.push(name)
          skippedTrip?.(name)
        }),
      )
      const trips = all.filter(({ trip }) => !isUntouchedExample(trip))
      const table = new ShareRepository(this.db)
      const shares = await table.findAll()
      const orphans = await table.findOrphans()
      const contents: SavedTrip[] = []
      const archive = await packBackup(
        trips,
        await this.repository.rates.findAll(),
        (path) => this.files.readAttachment(path),
        skipped,
        skippedTrip,
        (saved) => linksForBackup(shares, saved, orphans),
        ({ id, name, updated_at: date }) =>
          contents.push({ id, name, date, link: linkStateOf(shares, id) }),
        unread,
      )
      return keepContents(archive, contents)
    }).catch((error: unknown) => {
      if (
        !(error instanceof TestDayOpenError || error instanceof NoTripsToBackUp)
      ) {
        recordFault('fault:backup')
      }
      throw error
    })
  }

  // Before a deletion, a partial copy could be the only one left. The copy has no link,
  // because the link ends with the trip.
  async createForTrip(id: string) {
    return withAttachmentAccess(async () => {
      const trips = await readRealTrips(this.db, () =>
        this.repository.readTrips(new Set([id])),
      )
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
    // A file that we cannot read must not start the cleanup of device files.
    const backup = await this.open(archive).catch((error: unknown) => {
      recordFault('fault:restore')
      throw error
    })
    try {
      return await withAttachmentAccess(() =>
        this.restoreTrips(backup, confirm, skipped),
      )
    } finally {
      // Staged files can be discarded only after the transaction has settled.
      await cleanAttachments(this.db, { files: this.files })
      backupTurns.value += 1
    }
  }

  /**
   * Restores a backup from the browser, and counts both sides after it. The numbers
   * of the app come from its own store, so that they prove what it really holds.
   */
  async moveIn(archive: Uint8Array, confirm: Confirm): Promise<Moved> {
    const backup = await this.open(archive)
    const { leftOut } = backup
    // Nobody can say then that all came over, so nothing may change.
    if (!leftOut) throw new BackupError(OLD_BACKUP)
    try {
      return await withAttachmentAccess(async () => {
        await this.restoreTrips(backup, confirm)
        const ids = new Set(backup.trips.map(({ trip }) => trip.id))
        const contents = new Set(backup.hashes.values())
        return {
          leftOut,
          inBackup: await amountsOf(backup.trips, (path) =>
            Promise.resolve(backup.attachments.has(path)),
          ),
          inApp: await amountsOf(
            await this.repository.readTrips(ids),
            async (path) => contents.has(await hashOf(this.files, path)),
          ),
        }
      })
    } finally {
      await cleanAttachments(this.db, { files: this.files })
      backupTurns.value += 1
    }
  }

  /**
   * Takes only the files that are missing on this device. The backup of a phone brings
   * newer trips than an older backup file, so a normal restore would lose changes.
   *
   * @returns The number of files that came back, without the small pictures.
   */
  async bringMissingFiles(archive: Uint8Array): Promise<number> {
    const { trips, attachments } = await unpackBackup(archive)
    try {
      return await withAttachmentAccess(async () => {
        const saved = new Map(
          trips.flatMap(({ booking_attachments: files }) =>
            files.map((file) => [file.id, file]),
          ),
        )
        const bring = async (to?: string, from?: string): Promise<boolean> => {
          const bytes = from && attachments.get(from)
          if (!to || !bytes || (await this.isHere(to))) return false
          await this.files.writeAttachment(
            to,
            new Blob([bytes as Uint8Array<ArrayBuffer>]),
          )
          return true
        }
        let count = 0
        const local = await this.repository.readTrips()
        for (const row of local.flatMap((trip) => trip.booking_attachments)) {
          const file = saved.get(row.id)
          const isSame =
            file?.booking_id === row.booking_id &&
            file.size_bytes === row.size_bytes
          if (!isSame) continue
          if (await bring(row.file_path, file.file_path)) count++
          await bring(row.thumbnail_path, file.thumbnail_path)
        }
        return count
      })
    } finally {
      backupTurns.value += 1
    }
  }

  private async isHere(path: string): Promise<boolean> {
    try {
      await this.files.readAttachment(path)
      return true
    } catch {
      return false
    }
  }

  private async open(archive: Uint8Array): Promise<OpenBackup> {
    const backup = await unpackBackup(archive)
    return { ...backup, files: new BackupFiles(this.files, backup) }
  }

  private async restoreTrips(
    archive: OpenBackup,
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
    { trips, files }: OpenBackup,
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
        files.changedIn(data, state),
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
    { trips, rates, links, files }: OpenBackup,
    { keep, replace }: Answers,
    added: ReadonlySet<string>,
    skipped?: (name: string) => void,
  ): Promise<number | 'identical'> {
    const selected = trips.filter(
      ({ trip }) => replace.has(trip.id) || added.has(trip.id),
    )
    // The trip of the link must match the backup, also when no row needs a write.
    const matches = new Set(
      trips.map(({ trip }) => trip.id).filter((id) => !keep.has(id)),
    )
    if (!selected.length) {
      // Rates belong to the device. The database keeps the newer rate per pair.
      if (rates.length || links.length)
        await this.repository.restore([], new Set(), rates, links, matches)
      return trips.length > 0 && keep.size === 0 ? 'identical' : 0
    }

    // This restore holds the lock for the files, so they cannot change after this.
    const onDevice = new Map<string, string>()
    for (const seen of replace.values()) {
      const now = await readState(seen.trip, this.files)
      if (!isSameState(seen, now)) {
        throw new TripChangedError('A file changed during the restore.')
      }
      for (const [path, hash] of now.files) onDevice.set(path, hash)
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
          (path) => files.place(path, onDevice, kept),
          (name) => names.push(name),
        ),
      )
    }
    await this.repository.restore(
      ready,
      new Set(replace.keys()),
      rates,
      links,
      matches,
      requireSameTrips(replace, added),
    )
    for (const name of names) skipped?.(name)
    return ready.length
  }
}
