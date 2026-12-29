import type { TripFiles } from '@/domains/booking/services/phone-files'

function check(path: string): void {
  const parts = path.split('/')
  if (parts.length !== 2) throw new Error('A path has a booking and a file.')
  if (parts.some((part) => ['', '.', '..'].includes(part)))
    throw new Error('This is not the name of a file.')
}

/** Runs the work later, and turns a thrown error into a refused promise. */
const inLine = <T>(work: () => T): Promise<T> => Promise.resolve().then(work)

/** Stands in for the native part of the phone app that keeps the files. */
export function fakeTripFiles() {
  const waiting = new Map<string, Buffer>()
  const files = new Map<string, Buffer>()
  const phone: TripFiles = {
    append: ({ id, piece }) =>
      inLine(() => {
        const bytes = Buffer.from(piece, 'base64')
        waiting.set(id, Buffer.concat([waiting.get(id) ?? Buffer.of(), bytes]))
      }),
    finish: ({ id, path, size }) =>
      inLine(() => {
        check(path)
        const bytes = waiting.get(id)
        if (bytes?.length !== size) throw new Error('A part is missing.')
        if (files.has(path)) throw new Error('This file is already there.')
        files.set(path, bytes)
        waiting.delete(id)
      }),
    discard: ({ id }) => inLine(() => void waiting.delete(id)),
    find: ({ path }) =>
      inLine(() => {
        check(path)
        const file = files.get(path)
        return file ? { address: path, size: file.length } : {}
      }),
    remove: ({ path }) =>
      inLine(() => {
        check(path)
        return { found: files.delete(path) }
      }),
    list: () => inLine(() => ({ paths: [...files.keys()] })),
    clearCamera: () => Promise.resolve(),
    deleteAll: () =>
      inLine(() => {
        waiting.clear()
        files.clear()
      }),
  }
  const read = (address: string) =>
    inLine(() => new Blob([new Uint8Array(files.get(address) ?? [])]))
  return { phone, read, files, waiting }
}
