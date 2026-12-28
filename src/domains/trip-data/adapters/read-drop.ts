import { TripSize } from '@/lib/trkip-format/trip-size'
import { adaptFolder } from './folder-adapter'
import { readAsText } from './read-trip-files'
import { isTripEntry } from './trip-entry'

export async function readDrop(
  items: DataTransferItemList,
): Promise<Map<string, string>> {
  // The browser clears the live list when the drop handler yields.
  const roots = Array.from(items, (item) => {
    const entry = item.webkitGetAsEntry?.()
    return entry?.isDirectory ? entry : (item.getAsFile?.() ?? entry)
  })
  return readFolder(roots)
}

/** A drop and a choice in the file picker have the same limits and names. */
export async function readFolder(
  roots: readonly (File | FileSystemEntry | null)[],
): Promise<Map<string, string>> {
  const total = new TripSize()
  const files: [string, File][] = []

  async function collect(entry: File | FileSystemEntry, path: string) {
    if (!(entry instanceof File) && entry.isDirectory) {
      if (entry.name === '__MACOSX') return
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject),
        )
        if (!batch.length) return
        for (const child of batch) {
          await collect(child, path ? `${path}/${child.name}` : child.name)
        }
      }
    }
    if (!isTripEntry(path)) return
    const file =
      entry instanceof File
        ? entry
        : await new Promise<File>((resolve, reject) =>
            (entry as FileSystemFileEntry).file(resolve, reject),
          )
    total.add(file.size)
    files.push([path, file])
  }

  for (const root of roots) {
    if (!root) continue
    // A drop starts inside the folder. A choice includes the folder name.
    const path =
      root instanceof File
        ? root.webkitRelativePath?.replace(/^[^/]+\//, '') || root.name
        : root.isDirectory
          ? ''
          : root.name
    await collect(root, path)
  }

  // Check for duplicate paths before reading the first file.
  const contents = new Map<string, string>()
  for (const [name, file] of adaptFolder(files)) {
    contents.set(name, await readAsText(file))
  }
  return contents
}
