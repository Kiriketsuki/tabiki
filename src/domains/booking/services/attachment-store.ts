import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
} from 'idb'
import { isPageAway, never, onPageAway } from '@/shared/page-away'
import { isPhoneApp } from '@/shared/phone-app'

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

type Mode = 'readonly' | 'readwrite'
type Files<M extends Mode> = IDBPObjectStore<
  AttachmentDatabase,
  ['files'],
  'files',
  M
>

/**
 * Runs all requests of one transaction. The commit goes out with the last request, so
 * that a page in the memory of Safari never blocks the store. `ask` must make all of
 * its requests before it waits.
 */
async function askAttachmentStore<T, M extends Mode>(
  mode: M,
  ask: (files: Files<M>) => Promise<T>,
): Promise<T> {
  return withAttachmentStore(async (db) => {
    const transaction = db.transaction('files', mode)
    const answer = ask(transaction.store)
    transaction.commit()
    const [result] = await Promise.all([answer, transaction.done])
    return result
  })
}

async function withAttachmentStore<T>(
  run: (db: IDBPDatabase<AttachmentDatabase>) => Promise<T>,
): Promise<T> {
  if (isPageAway()) return never()
  const db = await openDB<AttachmentDatabase>('tabiki-attachments', 1, {
    upgrade(store, _from, _to, transaction) {
      store.createObjectStore('files')
      transaction.commit()
    },
  })
  const stopWatching = onPageAway(() => db.close())
  try {
    if (isPageAway()) return await never()
    return await run(db)
  } finally {
    stopWatching()
    db.close()
  }
}

export const browserFiles: AttachmentStore = {
  async add(path, file) {
    const bytes = await file.arrayBuffer()
    if (bytes.byteLength !== file.size)
      throw new Error('Tabiki could not read the whole file.')
    // add rejects a duplicate key. Wait for the transaction before creating a row.
    await askAttachmentStore('readwrite', (files) =>
      files.add({ bytes, type: file.type }, path),
    )
  },
  async get(path) {
    const saved = await askAttachmentStore('readonly', (files) =>
      files.get(path),
    )
    return saved && new Blob([saved.bytes], { type: saved.type })
  },
  remove: (path) =>
    askAttachmentStore('readwrite', async (files) => {
      const [found] = await Promise.all([
        files.getKey(path),
        files.delete(path),
      ])
      return !!found
    }),
  paths: () => askAttachmentStore('readonly', (files) => files.getAllKeys()),
  async isWritable() {
    try {
      await askAttachmentStore('readwrite', () => Promise.resolve())
      return true
    } catch {
      return false
    }
  },
}

/**
 * The phone app keeps the files outside the browser, which the system can clear. The web
 * app never loads the code for it.
 */
export const attachmentStore = async (): Promise<AttachmentStore> =>
  isPhoneApp() ? (await import('./phone-files')).phoneFiles() : browserFiles

export const canSaveAttachments = async (): Promise<boolean> =>
  (await attachmentStore()).isWritable()
