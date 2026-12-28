import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'
import { receiveFiles } from '@/app/phone-incoming'
import {
  addWaitingFile,
  hasFailedFile,
  removeWaitingFile,
  reportFailedFile,
  setSavingFile,
  waitingFiles,
} from '@/shared/incoming-file'

type Listener = (file: object) => void
const phone = vi.hoisted(() => ({
  listener: undefined as Listener | undefined,
  clear: vi.fn(() => Promise.resolve()),
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: { convertFileSrc: (address: string) => address },
  registerPlugin: () => ({
    addListener: (_event: string, listener: Listener) => {
      phone.listener = listener
      return Promise.resolve()
    },
    clear: phone.clear,
  }),
}))

const FILE = {
  address: 'a',
  name: 'ticket.pdf',
  type: 'application/pdf',
  size: 3,
}
const push = vi.fn(() => Promise.resolve())

describe('A file from another app', () => {
  beforeEach(async () => {
    vi.stubGlobal('alert', vi.fn())
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('pdf')))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await receiveFiles({ push } as unknown as Router)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    document.body.innerHTML = ''
    waitingFiles.value.forEach(removeWaitingFile)
    reportFailedFile(false)
  })

  const names = () => waitingFiles.value.map(({ name }) => name)

  it('opens the question, and the phone deletes only this copy', async () => {
    phone.listener?.(FILE)
    await vi.waitFor(() => expect(push).toHaveBeenCalledOnce())
    expect(push).toHaveBeenCalledWith({ name: 'open-file' })
    expect(phone.clear).toHaveBeenCalledExactlyOnceWith({ address: 'a' })
    expect(names()).toEqual(['ticket.pdf'])
    expect(alert).not.toHaveBeenCalled()
  })

  it('keeps two files that arrive together', async () => {
    phone.listener?.(FILE)
    phone.listener?.({ ...FILE, address: 'b', name: 'hotel.pdf' })
    await vi.waitFor(() => expect(names()).toEqual(['ticket.pdf', 'hotel.pdf']))
  })

  it('does not open the question of another file during a save', async () => {
    const other = new File(['pdf'], 'hotel.pdf')
    addWaitingFile(other)
    setSavingFile(other)
    phone.listener?.(FILE)
    await vi.waitFor(() => expect(phone.clear).toHaveBeenCalledOnce())
    setSavingFile(undefined)
    expect(push).not.toHaveBeenCalled()
    expect(names()).toEqual(['hotel.pdf', 'ticket.pdf'])
  })

  it('leaves an open window alone and tells that the file waits', async () => {
    document.body.innerHTML = '<div role="dialog"></div>'
    phone.listener?.(FILE)
    await vi.waitFor(() => expect(alert).toHaveBeenCalledOnce())
    expect(push).not.toHaveBeenCalled()
    expect(names()).toEqual(['ticket.pdf'])
  })

  it('keeps the file when a changed form does not let the person go', async () => {
    push.mockResolvedValueOnce({ type: 4 } as never)
    phone.listener?.(FILE)
    await vi.waitFor(() => expect(push).toHaveBeenCalledOnce())
    expect(names()).toEqual(['ticket.pdf'])
  })

  it('says it when a part of the file is missing', async () => {
    phone.listener?.({ ...FILE, size: 4 })
    await vi.waitFor(() => expect(hasFailedFile.value).toBe(true))
    expect(names()).toEqual([])
    expect(push).not.toHaveBeenCalled()
  })
})
