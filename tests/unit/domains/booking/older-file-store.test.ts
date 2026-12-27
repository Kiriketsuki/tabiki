// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AttachmentService,
  OldStoreRefusedError,
} from '@/domains/booking/services/AttachmentService'

vi.mock('@/domains/booking/services/attachment-store', () => ({
  attachmentStore: () => ({
    get: () => Promise.resolve(undefined),
    remove: () => Promise.resolve(false),
    paths: () => Promise.resolve([]),
  }),
}))

const fail = (name: string) => () =>
  Promise.reject(new DOMException('Browser text', name))

/** Each step gives the next folder, or fails with the error of a browser. */
function stubStore({
  root,
  folder,
  file,
}: {
  root?: () => Promise<never>
  folder?: () => Promise<never>
  file?: () => Promise<never>
}) {
  const booking = {
    getFileHandle:
      file ?? (() => Promise.resolve({ getFile: () => new Blob(['pdf']) })),
  }
  const files = { getDirectoryHandle: () => Promise.resolve(booking) }
  const top = {
    getDirectoryHandle: folder ?? (() => Promise.resolve(files)),
  }
  vi.stubGlobal('navigator', {
    storage: { getDirectory: root ?? (() => Promise.resolve(top)) },
  })
}

const read = () => new AttachmentService().readAttachment('flight/ticket.pdf')

describe('The older file store', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('opens a file of an older version', async () => {
    stubStore({})
    expect(await (await read()).text()).toBe('pdf')
  })

  it.each(['UnknownError', 'SecurityError', 'NotAllowedError'])(
    'says that the browser refuses the whole store after %s',
    async (name) => {
      stubStore({ root: fail(name) })
      await expect(read()).rejects.toThrow(OldStoreRefusedError)
      stubStore({ folder: fail(name) })
      await expect(read()).rejects.toThrow(OldStoreRefusedError)
    },
  )

  it('says that the file is not here when the store is empty', async () => {
    stubStore({ folder: fail('NotFoundError') })
    await expect(read()).rejects.toMatchObject({ name: 'NotFoundError' })
  })

  it('keeps the error when only the file does not open', async () => {
    stubStore({ file: fail('UnknownError') })
    await expect(read()).rejects.toMatchObject({ name: 'UnknownError' })
  })
})
