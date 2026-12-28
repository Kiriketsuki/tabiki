import type { AttachmentStore } from '@/domains/booking/services/attachment-store'
import { MAX_ATTACHMENT_BYTES } from '@/domains/booking/services/AttachmentService'
import { refuses, same } from './compare'

interface FileRule {
  readonly name: string
  readonly check: (files: AttachmentStore) => Promise<void>
}

const PLACE = 'rule-booking'

/** Each byte differs from its neighbour, and a zero is among them. */
export const contentOf = (
  size: number,
  seed: number,
): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(size)
  // `Uint8Array.from` needs seconds for the largest file.
  for (let index = 0; index < size; index++) bytes[index] = index * 7 + seed
  return bytes
}

export async function hasContent(
  file: Blob | undefined,
  wanted: Uint8Array,
): Promise<boolean> {
  if (file?.size !== wanted.length) return false
  const bytes = new Uint8Array(await file.arrayBuffer())
  return wanted.every((byte, index) => byte === bytes[index])
}

const blobOf = (size: number, seed = 1) => new Blob([contentOf(size, seed)])

/** A file of an older run can still be on the phone. */
export async function prepareFiles(files: AttachmentStore): Promise<void> {
  for (const path of await files.paths()) {
    if (path.startsWith(`${PLACE}/`)) await files.remove(path)
  }
}

/** The rules of each store for the attached files. Issue 264 holds the reasons. */
export const FILE_RULES: readonly FileRule[] = [
  {
    name: 'gives back each byte of a small, a large and an empty file',
    async check(files) {
      for (const size of [10, 2_000_001, 0]) {
        const path = `${PLACE}/${size} é.pdf`
        await files.add(path, blobOf(size))
        same(await hasContent(await files.get(path), contentOf(size, 1)), true)
      }
    },
  },
  {
    name: 'says that a file is missing',
    async check(files) {
      same((await files.get(`${PLACE}/none.pdf`)) === undefined, true)
      same(await files.remove(`${PLACE}/none.pdf`), false)
    },
  },
  {
    name: 'never replaces another file',
    async check(files) {
      const path = `${PLACE}/twice.pdf`
      await files.add(path, blobOf(10, 1))
      await refuses(files.add(path, blobOf(20, 2)), /./)
      same(await hasContent(await files.get(path), contentOf(10, 1)), true)
    },
  },
  {
    name: 'names each file until it is gone',
    async check(files) {
      const [first, second] = [`${PLACE}/a.pdf`, `${PLACE}/b.pdf`]
      const names = async () =>
        (await files.paths())
          .filter((path) => path.startsWith(`${PLACE}/`))
          .sort()
      await files.add(first, blobOf(10))
      await files.add(second, blobOf(10))
      same(await names(), [first, second])
      same(await files.remove(first), true)
      same(await names(), [second])
    },
  },
]

/** Only for the phone: it gets a file in pieces, and its paths are real folders. */
export const PHONE_FILE_RULES: readonly FileRule[] = [
  {
    name: 'keeps a file of the largest size that Tabiki allows',
    async check(files) {
      const path = `${PLACE}/largest.pdf`
      await files.add(path, blobOf(MAX_ATTACHMENT_BYTES))
      const wanted = contentOf(MAX_ATTACHMENT_BYTES, 1)
      same(await hasContent(await files.get(path), wanted), true)
      same(await files.remove(path), true)
    },
  },
  {
    name: 'opens only its own folder',
    async check(files) {
      const paths = ['../a.pdf', './a.pdf', 'a/..', 'a/b/c.pdf', '/a.pdf']
      for (const path of [...paths, 'a.pdf']) {
        await refuses(files.add(path, blobOf(1)), /name|path/)
        // A trip file can name such a path. Its import must go on without the file.
        same((await files.get(path)) === undefined, true)
        same(await files.remove(path), false)
      }
    },
  },
]
