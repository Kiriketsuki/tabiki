declare module '@/shared/db/vfs/IDBAtomicVFS.js' {
  export class IDBAtomicVFS {
    constructor(idbDatabaseName: string, onDelete?: () => void)
  }
}
