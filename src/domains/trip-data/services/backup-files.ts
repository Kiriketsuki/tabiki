import type { AttachmentService } from '@/domains/booking/services/AttachmentService'
import type { TripBackup } from '../repositories/BackupRepository'
import { hashOf, NO_FILE, type TripState } from './restore-check'

type DeviceFiles = Pick<AttachmentService, 'readAttachment' | 'writeAttachment'>

interface FilesOfBackup {
  /** The path of each file in the backup, with its content. */
  readonly attachments: ReadonlyMap<string, Uint8Array>
  /** The same paths, with a hash of the content. */
  readonly hashes: ReadonlyMap<string, string>
}

/** The attached files of one backup during one restore. */
export class BackupFiles {
  /** A repeated question starts the restore again, and it uses these files again. */
  readonly #written = new Map<string, string>()

  constructor(
    private readonly device: DeviceFiles,
    private readonly backup: FilesOfBackup,
  ) {}

  /** Names the attachments whose content differs between the device and the backup. */
  changedIn(incoming: TripBackup, { trip, files }: TripState): Set<string> {
    const existing = new Map(
      trip.booking_attachments.map((file) => [file.id, file]),
    )
    const isSame = (onDevice?: string, inBackup?: string): boolean => {
      if (!onDevice || !inBackup) return !onDevice && !inBackup
      // A missing or unreadable file has no hash, so it differs too.
      return files.get(onDevice) === this.backup.hashes.get(inBackup)
    }
    return new Set(
      incoming.booking_attachments
        .filter((file) => {
          const current = existing.get(file.id)
          return (
            current &&
            !(
              isSame(current.file_path, file.file_path) &&
              isSame(current.thumbnail_path, file.thumbnail_path)
            )
          )
        })
        .map(({ id }) => id),
    )
  }

  /**
   * Makes sure that the device has a file of the backup.
   *
   * @param onDevice The hashes that the restore knows already.
   * @param kept The paths that the rows of the device use.
   * @returns The path of the file on the device.
   */
  async place(
    path: string,
    onDevice: ReadonlyMap<string, string>,
    kept: ReadonlySet<string>,
  ): Promise<string> {
    const bytes = this.backup.attachments.get(path)
    if (!bytes) throw new Error('The backup lacks an attachment.')
    const written = this.#written.get(path)
    if (written) return written

    const current = onDevice.get(path) ?? (await hashOf(this.device, path))
    if (current === this.backup.hashes.get(path)) return path
    // Preserve a missing file's path as well. A failed restore must not change
    // what a row in the old trip opens.
    const isFree = current === NO_FILE && !kept.has(path)
    const target = isFree ? path : freshPath(path)
    await this.device.writeAttachment(
      target,
      new Blob([bytes as Uint8Array<ArrayBuffer>]),
    )
    if ((await this.device.readAttachment(target)).size !== bytes.length) {
      throw new Error('The file size changed during restore.')
    }
    this.#written.set(path, target)
    return target
  }
}

function freshPath(path: string): string {
  const [folder, name] = path.split('/')
  return `${folder}/${crypto.randomUUID()}-${name}`
}
