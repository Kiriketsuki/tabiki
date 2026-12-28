// SQLite file system on IndexedDB. Each save is one IndexedDB transaction.
// Based on wa-sqlite/src/examples/IDBMinimalVFS.js (Copyright 2022 Roy T. Hashimoto).
//
// SQLite sends all pages of a save between BEGIN_ATOMIC_WRITE and
// COMMIT_ATOMIC_WRITE (https://sqlite.org/c3ref/c_fcntl_begin_atomic_write.html).
// This file system keeps those pages in memory and writes them together. If the
// page dies, IndexedDB drops the whole save, so a save needs no journal on disk.
//
// Each transaction gets its commit() together with its last request. Without that, the
// browser waits until the page handled the last answer. Safari can freeze a page that
// the person left, and that answer then never comes. See page-away.ts.
//
// SQLite still uses a rollback journal for the first save of a new database and
// for a save that is larger than its page cache. That path must stay correct.
import * as VFS from 'wa-sqlite/src/VFS.js'
import { WebLocksExclusive } from 'wa-sqlite/src/examples/WebLocks.js'
import { isPageAway, never, onPageAway, requestLock } from '@/shared/page-away'

const STORE = 'blocks'
const SECTOR_SIZE = 512

// Opcodes from sqlite3.h. wa-sqlite does not export them.
const FCNTL_BEGIN_ATOMIC_WRITE = 31
const FCNTL_COMMIT_ATOMIC_WRITE = 32
const FCNTL_ROLLBACK_ATOMIC_WRITE = 33

// Keys hold the negative file position, so the first match of a range is the
// block at or before a position. "0 - position" never gives -0. Chromium can
// bring back a deleted record with the key -0 when a page dies in an open
// transaction. An old journal then came back and destroyed the database.
const keyOffset = (position) => 0 - position

const pathOf = (name) => new URL(name, 'file://localhost/').pathname

// All blocks of a file from one position to the end of the file.
const blocksFrom = (path, position) =>
  IDBKeyRange.bound([path, -Infinity], [path, keyOffset(position)])

// The block that holds a position is the first match in this range.
const blocksUpTo = (path, position) =>
  IDBKeyRange.bound([path, keyOffset(position)], [path, Infinity])

const endOf = (block) => block.data.byteLength - block.offset

/** The locks of wa-sqlite, but a page that is away does not keep them. */
class PageLocks extends WebLocksExclusive {
  #releasers = new Map()

  _acquireWebLock(name, options) {
    return new Promise((resolve, reject) => {
      requestLock(name, options, (lock) => {
        resolve(lock)
        return new Promise((release) => this.#releasers.set(name, release))
      }).catch(reject)
    })
  }

  _releaseWebLock(name) {
    this.#releasers.get(name)?.()
    this.#releasers.delete(name)
  }
}

export class IDBAtomicVFS extends VFS.Base {
  #files = new Map()
  #connection = null
  #unsynced = []
  #isDeleted = false
  #onDelete
  #stopWatching

  constructor(idbDatabaseName, onDelete = () => {}) {
    super()
    this.name = idbDatabaseName
    this.#onDelete = onDelete
    // The connection closes after the transactions that already have their commit.
    this.#stopWatching = onPageAway(() => {
      this.#connection?.then((connection) => connection.close()).catch(() => {})
    })
  }

  async close() {
    this.#stopWatching()
    for (const fileId of [...this.#files.keys()]) {
      await this.xClose(fileId)
    }
    const connection = await this.#connection
    connection?.close()
    this.#connection = null
  }

  xOpen(name, fileId, flags, pOutFlags) {
    return this.#guard(VFS.SQLITE_CANTOPEN, async () => {
      const path = pathOf(name ?? `null_${fileId}`)
      const last = await this.#lastBlock(path)
      if (!last) {
        if (!(flags & VFS.SQLITE_OPEN_CREATE)) return VFS.SQLITE_CANTOPEN
        await this.#write((store) => store.put(emptyFile(path)))
      }
      this.#files.set(fileId, {
        path,
        flags,
        fileSize: last ? endOf(last) : 0,
        batch: null,
        locks: new PageLocks(path),
      })
      pOutFlags.setInt32(0, flags & VFS.SQLITE_OPEN_READONLY, true)
      return VFS.SQLITE_OK
    })
  }

  xClose(fileId) {
    return this.#guard(VFS.SQLITE_IOERR, async () => {
      const file = this.#files.get(fileId)
      this.#files.delete(fileId)
      if (file && file.flags & VFS.SQLITE_OPEN_DELETEONCLOSE) {
        await this.#write((store) => store.delete(blocksFrom(file.path, 0)))
      }
      return VFS.SQLITE_OK
    })
  }

  xRead(fileId, pData, iOffset) {
    return this.#guard(VFS.SQLITE_IOERR, async () => {
      const { path } = this.#files.get(fileId)
      let done = 0
      // A read can cross blocks. The replay of a journal that stops after its
      // first page does this. A short read there makes each later open fail.
      while (done < pData.byteLength) {
        const position = iOffset + done
        const block = await this.#read((store) =>
          store.get(blocksUpTo(path, position)),
        )
        if (!block || endOf(block) <= position) {
          pData.fill(0, done)
          return VFS.SQLITE_IOERR_SHORT_READ
        }
        const start = position + block.offset
        const part = block.data.subarray(
          start,
          start + pData.byteLength - done,
        )
        pData.set(part, done)
        done += part.byteLength
      }
      return VFS.SQLITE_OK
    })
  }

  xWrite(fileId, pData, iOffset) {
    const file = this.#files.get(fileId)
    const block = {
      path: file.path,
      offset: keyOffset(iOffset),
      data: pData.slice(),
    }
    if (file.batch) {
      file.batch.blocks.push(block)
    } else {
      this.#writeLater((store) => store.put(block))
    }
    file.fileSize = Math.max(file.fileSize, iOffset + pData.byteLength)
    return VFS.SQLITE_OK
  }

  xTruncate(fileId, iSize) {
    const file = this.#files.get(fileId)
    file.fileSize = iSize
    this.#writeLater((store) => {
      store.delete(blocksFrom(file.path, iSize))
      if (iSize === 0) store.put(emptyFile(file.path))
    })
    return VFS.SQLITE_OK
  }

  xSync() {
    return this.#guard(VFS.SQLITE_IOERR, async () => {
      const writes = this.#unsynced
      this.#unsynced = []
      await Promise.all(writes)
      return VFS.SQLITE_OK
    })
  }

  xFileSize(fileId, pSize64) {
    const file = this.#files.get(fileId)
    pSize64.setBigInt64(0, BigInt(file.fileSize), true)
    return VFS.SQLITE_OK
  }

  xLock(fileId, flags) {
    return this.#guard(VFS.SQLITE_IOERR, async () => {
      const file = this.#files.get(fileId)
      const result = await file.locks.lock(flags)
      if (
        result === VFS.SQLITE_OK &&
        file.locks.state === VFS.SQLITE_LOCK_SHARED
      ) {
        // Another tab can change the file while this tab holds no lock.
        const last = await this.#lastBlock(file.path)
        if (last) file.fileSize = endOf(last)
      }
      return result
    })
  }

  xUnlock(fileId, flags) {
    return this.#guard(VFS.SQLITE_IOERR, () =>
      this.#files.get(fileId).locks.unlock(flags),
    )
  }

  xCheckReservedLock(fileId, pResOut) {
    // SQLite asks this with a shared lock, before it replays a journal. A shared
    // lock is exclusive here, so no other tab can hold the reserved lock. A
    // query of the browser locks can still list the lock of a page that died.
    pResOut.setInt32(0, 0, true)
    return VFS.SQLITE_OK
  }

  xSectorSize() {
    return SECTOR_SIZE
  }

  xDeviceCharacteristics() {
    // SAFE_APPEND stops SQLite from writing 12 bytes over the journal header. A
    // write here replaces a whole block, so that would destroy the header.
    // SEQUENTIAL is absent, because SQLite must sync the journal before it
    // changes the database.
    return (
      VFS.SQLITE_IOCAP_BATCH_ATOMIC |
      VFS.SQLITE_IOCAP_SAFE_APPEND |
      VFS.SQLITE_IOCAP_UNDELETABLE_WHEN_OPEN
    )
  }

  xFileControl(fileId, op) {
    const file = this.#files.get(fileId)
    switch (op) {
      case FCNTL_BEGIN_ATOMIC_WRITE:
        file.batch = { blocks: [], fileSize: file.fileSize }
        return VFS.SQLITE_OK

      case FCNTL_COMMIT_ATOMIC_WRITE:
        // After SQLITE_IOERR, SQLite tries again with a journal that it does not
        // sync. That can keep half a save. SQLITE_FULL ends the save instead.
        return this.#guard(VFS.SQLITE_FULL, async () => {
          const { blocks } = file.batch
          await this.#write((store) => {
            for (const block of blocks) store.put(block)
          })
          file.batch = null
          return VFS.SQLITE_OK
        })

      case FCNTL_ROLLBACK_ATOMIC_WRITE:
        if (file.batch) file.fileSize = file.batch.fileSize
        file.batch = null
        return VFS.SQLITE_OK

      default:
        return VFS.SQLITE_NOTFOUND
    }
  }

  xAccess(name, flags, pResOut) {
    return this.#guard(VFS.SQLITE_IOERR, async () => {
      const last = await this.#lastBlock(pathOf(name))
      pResOut.setInt32(0, last ? 1 : 0, true)
      return VFS.SQLITE_OK
    })
  }

  xDelete(name) {
    return this.#guard(VFS.SQLITE_IOERR, async () => {
      await this.#write((store) => store.delete(blocksFrom(pathOf(name), 0)))
      return VFS.SQLITE_OK
    })
  }

  // ---- private helpers -------------------------------------------------

  /** Runs an async step for SQLite and turns an exception into an error code. */
  #guard(errorCode, step) {
    return this.handleAsync(async () => {
      try {
        return await step()
      } catch (error) {
        console.error('The trip database could not use IndexedDB.', error)
        return errorCode
      }
    })
  }

  #lastBlock(path) {
    return this.#read((store) => store.get(blocksFrom(path, 0)))
  }

  /** Resolves with the result of one request. */
  async #read(request) {
    const connection = await this.#connect()
    return new Promise((resolve, reject) => {
      const transaction = connection.transaction(STORE, 'readonly')
      const pending = request(transaction.objectStore(STORE))
      transaction.commit()
      pending.onsuccess = () => resolve(pending.result)
      pending.onerror = () => reject(pending.error)
    })
  }

  /** Makes all changes in one transaction. Resolves after the commit. */
  async #write(change) {
    const connection = await this.#connect()
    return new Promise((resolve, reject) => {
      const transaction = connection.transaction(STORE, 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('IndexedDB stopped the write.'))
      try {
        change(transaction.objectStore(STORE))
        transaction.commit()
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    })
  }

  /** Starts a write that the next xSync waits for. */
  #writeLater(change) {
    const write = this.#write(change)
    // xSync reports the error. This handler stops a second, unhandled report.
    write.catch(() => {})
    this.#unsynced.push(write)
  }

  async #connect() {
    if (isPageAway()) return never()
    const forget = () => {
      this.#connection = null
    }
    // A new connection would make an empty database behind the back of the app.
    if (this.#isDeleted) throw new Error('Another window deleted the trips.')
    if (!this.#connection) {
      this.#connection = openDatabase(this.name, forget, () => {
        this.#isDeleted = true
        this.#onDelete()
      })
      this.#connection.catch(forget)
    }
    return this.#connection
  }
}

const emptyFile = (path) => ({ path, offset: 0, data: new Uint8Array(0) })

function openDatabase(name, onClose, onDelete) {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(name, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: ['path', 'offset'] })
      request.transaction.commit()
    }
    request.onsuccess = () => {
      // Safari can close the connection of a page in the background.
      request.result.onclose = onClose
      // Another window deletes the database. An open connection would block that, and
      // this window would go on with trips that disappear later.
      request.result.onversionchange = () => {
        request.result.close()
        onDelete()
      }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  })
}
