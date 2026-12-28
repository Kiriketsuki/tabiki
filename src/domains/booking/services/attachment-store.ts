import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
} from 'idb'
import { isPageAway, never, onPageAway } from '@/shared/page-away'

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
export async function askAttachmentStore<T, M extends Mode>(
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

export async function canSaveAttachments(): Promise<boolean> {
  try {
    await askAttachmentStore('readwrite', () => Promise.resolve())
    return true
  } catch {
    return false
  }
}
