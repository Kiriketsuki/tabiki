// Keep worker-only types out of the app's DOM declarations. Safari used
// promises for flush and close before these methods became synchronous.
interface WorkerFile extends FileSystemFileHandle {
  createSyncAccessHandle(): Promise<{
    write(bytes: Uint8Array, options: { at: number }): number
    flush(): void | Promise<void>
    close(): void | Promise<void>
  }>
}

export interface AttachmentWrite {
  directory: string
  bookingId: string
  name: string
  bytes: ArrayBuffer
}

async function write(root: FileSystemDirectoryHandle, input: AttachmentWrite) {
  const directory = await root.getDirectoryHandle(input.directory)
  const parent = await directory.getDirectoryHandle(input.bookingId)
  const file = (await parent.getFileHandle(input.name)) as WorkerFile
  const access = await file.createSyncAccessHandle()
  try {
    const bytes = new Uint8Array(input.bytes)
    let offset = 0
    while (offset < bytes.length) {
      const written = access.write(bytes.subarray(offset), { at: offset })
      if (!written) throw new Error('The device stopped writing the file.')
      offset += written
    }
    await access.flush()
  } finally {
    await access.close()
  }
}

async function run(input: AttachmentWrite | null) {
  const root = await navigator.storage.getDirectory()
  if (
    typeof (FileSystemFileHandle.prototype as WorkerFile)
      .createSyncAccessHandle !== 'function'
  ) {
    throw new Error('This device cannot save attachments.')
  }
  if (input) await write(root, input)
}

self.onmessage = (event: MessageEvent<AttachmentWrite | null>) => {
  void run(event.data).then(
    () => self.postMessage(true),
    () => self.postMessage(false),
  )
}
