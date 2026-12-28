import { Capacitor, registerPlugin } from '@capacitor/core'
import { logger } from '@/shared/logger'
import type { AttachmentStore } from './attachment-store'

/**
 * The part of the phone app that holds the attached files: TripFilesPlugin.java and
 * TripFilesPlugin.swift. It opens only its own folder.
 */
export interface TripFiles {
  /** Adds one piece, in base64, to a file that has no name yet. */
  append(call: { readonly id: string; readonly piece: string }): Promise<void>
  /**
   * Waits until the file is on the disk, and gives it its name then. It fails when
   * another file has this name, or when a part of the file is missing.
   */
  finish(call: {
    readonly id: string
    readonly path: string
    readonly size: number
  }): Promise<void>
  /** Deletes the pieces of a file that gets no name. */
  discard(call: { readonly id: string }): Promise<void>
  /** Gives no address when there is no such file. */
  find(call: {
    readonly path: string
  }): Promise<{ readonly address?: string; readonly size?: number }>
  remove(call: { readonly path: string }): Promise<{ readonly found: boolean }>
  list(): Promise<{ readonly paths: readonly string[] }>
  deleteAll(): Promise<void>
}

interface ReportFile {
  shareReport(call: { readonly text: string }): Promise<void>
}

export const tripFiles = registerPlugin<TripFiles & ReportFile>('TripFiles')

/** Three bytes make four letters, so each piece must end after a group of three. */
const PIECE_BYTES = 3 * 256 * 1024
/** A longer list of arguments breaks some browsers. */
const LETTERS_AT_ONCE = 0x8000

async function toBase64(piece: Blob): Promise<string> {
  const bytes = new Uint8Array(await piece.arrayBuffer())
  if (bytes.length !== piece.size)
    throw new Error('Tabiki could not read the whole file.')
  let text = ''
  for (let at = 0; at < bytes.length; at += LETTERS_AT_ONCE) {
    text += String.fromCharCode(...bytes.subarray(at, at + LETTERS_AT_ONCE))
  }
  return btoa(text)
}

/**
 * A trip file from another place can name any path. The phone refuses such a path, but
 * an import must see it as a missing file.
 */
function canHaveFile(path: string): boolean {
  const parts = path.split('/')
  return parts.length === 2 && !parts.some((part) => /^\.{0,2}$/.test(part))
}

/** The caller compares the size, because the iPhone gives a film without a status. */
const readFrom = async (address: string): Promise<Blob> =>
  (await fetch(Capacitor.convertFileSrc(address))).blob()

export const phoneFiles = (
  phone: TripFiles = tripFiles,
  read: (address: string) => Promise<Blob> = readFrom,
): AttachmentStore => ({
  async add(path, file) {
    const id = crypto.randomUUID()
    try {
      // An empty file also needs one piece, because the phone makes the file with it.
      for (let at = 0; at === 0 || at < file.size; at += PIECE_BYTES) {
        const piece = await toBase64(file.slice(at, at + PIECE_BYTES))
        await phone.append({ id, piece })
      }
      await phone.finish({ id, path, size: file.size })
    } catch (error) {
      // A full phone needs the room back now, and not at the next start of the app.
      await phone
        .discard({ id })
        .catch((reason: unknown) =>
          logger.error('Could not delete the pieces of a file.', reason),
        )
      throw error
    }
  },
  async get(path) {
    if (!canHaveFile(path)) return undefined
    const { address, size } = await phone.find({ path })
    if (!address) return undefined
    const file = await read(address)
    if (file.size !== size)
      throw new Error('Tabiki could not read the whole file.')
    return file
  },
  remove: async (path) =>
    canHaveFile(path) && (await phone.remove({ path })).found,
  paths: async () => [...(await phone.list()).paths],
  // The phone gives each app its own folder, so nothing can refuse it.
  isWritable: () => Promise.resolve(true),
})
