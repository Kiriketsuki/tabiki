import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { isPhoneApp } from '@/shared/phone-app'
import { phoneFiles } from './phone-files'

/** Keeps the attached files. A path has two parts: the booking and the file. */
export interface AttachmentStore {
  /** Ends when all of the file is saved. It never replaces another file. */
  add(path: string, file: Blob): Promise<void>
  get(path: string): Promise<Blob | undefined>
  /** Tells if the file was there. */
  remove(path: string): Promise<boolean>
  paths(): Promise<string[]>
  isWritable(): Promise<boolean>
}

// Keep binary data outside the trip database. Safari can store ArrayBuffers
// even when it cannot write File objects to the private file system.
interface AttachmentDatabase extends DBSchema {
  files: {
    key: string
    value: { bytes: ArrayBuffer; type: string }
  }
}

async function withDatabase<T>(
  run: (db: IDBPDatabase<AttachmentDatabase>) => Promise<T>,
) {
  const db = await openDB<AttachmentDatabase>('tabiki-attachments', 1, {
    upgrade(store) {
      store.createObjectStore('files')
    },
  })
  try {
    return await run(db)
  } finally {
    db.close()
  }
}

export const browserFiles: AttachmentStore = {
  async add(path, file) {
    const bytes = await file.arrayBuffer()
    if (bytes.byteLength !== file.size)
      throw new Error('Tabiki could not read the whole file.')
    // add rejects a duplicate key. Wait for the transaction before creating a row.
    await withDatabase((db) =>
      db.add('files', { bytes, type: file.type }, path),
    )
  },
  async get(path) {
    const saved = await withDatabase((db) => db.get('files', path))
    return saved && new Blob([saved.bytes], { type: saved.type })
  },
  remove: (path) =>
    withDatabase(async (db) => {
      const tx = db.transaction('files', 'readwrite')
      const found = await tx.store.getKey(path)
      if (found) await tx.store.delete(path)
      await tx.done
      return !!found
    }),
  paths: () => withDatabase((db) => db.getAllKeys('files')),
  async isWritable() {
    try {
      await withDatabase((db) => db.transaction('files', 'readwrite').done)
      return true
    } catch {
      return false
    }
  },
}

/** The phone app keeps the files outside the browser, which the system can clear. */
export const attachmentStore = (): AttachmentStore =>
  isPhoneApp() ? phoneFiles() : browserFiles

export const canSaveAttachments = (): Promise<boolean> =>
  attachmentStore().isWritable()
