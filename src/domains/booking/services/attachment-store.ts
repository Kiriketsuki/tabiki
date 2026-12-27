import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

// Keep binary data outside the trip database. Safari can store ArrayBuffers
// even when it cannot write File objects to the private file system.
interface AttachmentDatabase extends DBSchema {
  files: {
    key: string
    value: { bytes: ArrayBuffer; type: string }
  }
}

export async function withAttachmentStore<T>(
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

export async function canSaveAttachments(): Promise<boolean> {
  try {
    await withAttachmentStore((db) => db.transaction('files', 'readwrite').done)
    return true
  } catch {
    return false
  }
}
