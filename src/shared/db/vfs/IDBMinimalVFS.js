// Patched IDBMinimalVFS — fixes unawaited #idb.run() in xOpen that causes
// journal-file lookup errors to corrupt the IDB transaction chain.
// Original: wa-sqlite/src/examples/IDBMinimalVFS.js (Copyright 2022 Roy T. Hashimoto)
import * as VFS from 'wa-sqlite/src/VFS.js';
import { IDBContext } from 'wa-sqlite/src/examples/IDBContext.js';
import { WebLocksExclusive as WebLocks } from 'wa-sqlite/src/examples/WebLocks.js';

/** @type {{durability: "default"|"strict"|"relaxed"}} */
const DEFAULT_OPTIONS = { durability: "default" };

export class IDBMinimalVFS extends VFS.Base {
  /** @type {Map<number, Object>} */ #mapIdToFile = new Map();
  /** @type {IDBContext} */ #idb;
  #options;

  constructor(idbDatabaseName, options = DEFAULT_OPTIONS) {
    super();
    this.name = idbDatabaseName;
    this.#options = options;
    this.#idb = new IDBContext(openDatabase(idbDatabaseName), options);
  }

  async close() {
    for (const fileId of this.#mapIdToFile.keys()) {
      await this.xClose(fileId);
    }
    await this.#idb?.close();
    this.#idb = null;
  }

  xOpen(name, fileId, flags, pOutFlags) {
    return this.handleAsync(async () => {
      if (name === null) name = `null_${fileId}`;

      try {
        const url = new URL(name, 'file://localhost/');
        const file = {
          path: url.pathname,
          flags,
          fileSize: 0,
          locks: new WebLocks(url.pathname)
        };
        this.#mapIdToFile.set(fileId, file);

        // FIX: await the IDB run and use a flag instead of throwing inside
        // the transaction. Throwing inside #idb.run() aborts the IDB
        // transaction and corrupts the connection chain.
        let found = true;
        await this.#idb.run('readwrite', async ({blocks}) => {
          const lastBlock = await blocks.get(this.#bound(file, -Infinity));
          if (lastBlock) {
            file.fileSize = lastBlock.data.length - lastBlock.offset;
          } else if (flags & VFS.SQLITE_OPEN_CREATE) {
            blocks.put({
              path: file.path,
              offset: 0,
              data: new Uint8Array(0),
            });
          } else {
            found = false;
          }
        });

        if (!found) {
          this.#mapIdToFile.delete(fileId);
          return VFS.SQLITE_CANTOPEN;
        }

        pOutFlags.setInt32(0, flags & VFS.SQLITE_OPEN_READONLY, true);
        return VFS.SQLITE_OK;
      } catch (e) {
        console.error(e);
        return VFS.SQLITE_CANTOPEN;
      }
    });
  }

  xClose(fileId) {
    return this.handleAsync(async () => {
      try {
        const file = this.#mapIdToFile.get(fileId);
        if (file) {
          this.#mapIdToFile.delete(fileId);
          if (file.flags & VFS.SQLITE_OPEN_DELETEONCLOSE) {
            this.#idb.run('readwrite', ({blocks}) => {
              blocks.delete(this.#bound(file, -Infinity));
            });
          }
        }
        return VFS.SQLITE_OK;
      } catch (e) {
        console.error(e);
        return VFS.SQLITE_IOERR;
      }
    });
  }

  xRead(fileId, pData, iOffset) {
    return this.handleAsync(async () => {
      const file = this.#mapIdToFile.get(fileId);

      try {
        const block = await this.#idb.run('readonly', ({blocks}) => {
          return blocks.get(this.#bound(file, -iOffset));
        });

        if (!block) {
          pData.fill(0);
          return VFS.SQLITE_IOERR_SHORT_READ;
        }

        const blockOffset = iOffset + block.offset;
        const nBytesToCopy = Math.min(
          Math.max(block.data.byteLength - blockOffset, 0),
          pData.byteLength);
        pData.set(block.data.subarray(blockOffset, blockOffset + nBytesToCopy));

        if (nBytesToCopy < pData.byteLength) {
          pData.fill(0, nBytesToCopy, pData.byteLength);
          return VFS.SQLITE_IOERR_SHORT_READ;
        }
        return VFS.SQLITE_OK;
      } catch (e) {
        console.error(e);
        return VFS.SQLITE_IOERR;
      }
    });
  }

  xWrite(fileId, pData, iOffset) {
    const file = this.#mapIdToFile.get(fileId);

    try {
      const block = {
        path: file.path,
        offset: -iOffset,
        data: pData.slice()
      };
      this.#idb.run('readwrite', ({blocks}) => blocks.put(block));
      file.fileSize = Math.max(file.fileSize, iOffset + pData.byteLength);
      return VFS.SQLITE_OK;
    } catch (e) {
      console.error(e);
      return VFS.SQLITE_IOERR;
    }
  }

  xTruncate(fileId, iSize) {
    const file = this.#mapIdToFile.get(fileId);

    try {
      file.fileSize = iSize;
      this.#idb.run('readwrite', ({blocks}) => {
        blocks.delete(this.#bound(file, -Infinity, -iSize));
        if (iSize === 0) {
          blocks.put({
            path: file.path,
            offset: 0,
            data: new Uint8Array(0)
          });
        }
      });
      return VFS.SQLITE_OK;
    } catch (e) {
      console.error(e);
      return VFS.SQLITE_IOERR;
    }
  }

  xSync(fileId, flags) {
    if (this.#options.durability !== 'relaxed') {
      return this.handleAsync(async () => {
        try {
          await this.#idb.sync();
          return VFS.SQLITE_OK;
        } catch (e) {
          console.error(e);
          return VFS.SQLITE_IOERR;
        }
      });
    }
    return VFS.SQLITE_OK;
  }

  xFileSize(fileId, pSize64) {
    const file = this.#mapIdToFile.get(fileId);
    pSize64.setBigInt64(0, BigInt(file.fileSize), true);
    return VFS.SQLITE_OK;
  }

  xLock(fileId, flags) {
    return this.handleAsync(async () => {
      const file = this.#mapIdToFile.get(fileId);

      try {
        const result = await file.locks.lock(flags);
        if (result === VFS.SQLITE_OK && file.locks.state === VFS.SQLITE_LOCK_SHARED) {
          const lastBlock = await this.#idb.run('readonly', ({blocks}) => {
            return blocks.get(this.#bound(file, -Infinity));
          });
          if (lastBlock) {
            file.fileSize = lastBlock.data.length - lastBlock.offset;
          }
        }
        return result;
      } catch (e) {
        console.error(e);
        return VFS.SQLITE_IOERR;
      }
    });
  }

  xUnlock(fileId, flags) {
    return this.handleAsync(async () => {
      const file = this.#mapIdToFile.get(fileId);

      try {
        await file.locks.unlock(flags);
        return VFS.SQLITE_OK;
      } catch (e) {
        console.error(e);
        return VFS.SQLITE_IOERR;
      }
    });
  }

  xCheckReservedLock(fileId, pResOut) {
    return this.handleAsync(async () => {
      const file = this.#mapIdToFile.get(fileId);
      const isReserved = await file.locks.isSomewhereReserved();
      pResOut.setInt32(0, isReserved ? 1 : 0, true);
      return VFS.SQLITE_OK;
    });
  }

  xSectorSize() {
    return 512;
  }

  xDeviceCharacteristics() {
    return VFS.SQLITE_IOCAP_SAFE_APPEND |
           VFS.SQLITE_IOCAP_SEQUENTIAL |
           VFS.SQLITE_IOCAP_UNDELETABLE_WHEN_OPEN;
  }

  xAccess(name, flags, pResOut) {
    return this.handleAsync(async () => {
      const path = new URL(name, 'file://localhost/').pathname;

      try {
        const key = await this.#idb.run('readonly', ({blocks}) => {
          return blocks.getKey(this.#bound({path}, -Infinity));
        });
        pResOut.setInt32(0, key ? 1 : 0, true);
        return VFS.SQLITE_OK;
      } catch (e) {
        console.error(e);
        return VFS.SQLITE_IOERR;
      }
    });
  }

  xDelete(name, syncDir) {
    return this.handleAsync(async () => {
      const path = new URL(name, 'file://localhost/').pathname;

      try {
        const complete = this.#idb.run('readwrite', ({blocks}) => {
          return blocks.delete(this.#bound({path}, -Infinity));
        });
        if (syncDir) await complete;
        return VFS.SQLITE_OK;
      } catch (e) {
        console.error(e);
        return VFS.SQLITE_IOERR;
      }
    });
  }

  #bound(file, begin, end = Infinity) {
    return IDBKeyRange.bound([file.path, begin], [file.path, end]);
  }
}

function openDatabase(idbDatabaseName) {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(idbDatabaseName, 1);
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore('blocks', { keyPath: ['path', 'offset'] });
    });
    request.addEventListener('success', () => {
      resolve(request.result);
    });
    request.addEventListener('error', () => {
      reject(request.error);
    });
  });
}
