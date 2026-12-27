import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'
import { receiveFiles } from '@/app/phone-incoming'
import { incomingFile } from '@/shared/incoming-file'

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
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    vi.stubGlobal('alert', vi.fn())
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('pdf')))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await receiveFiles({ push } as unknown as Router)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    document.body.innerHTML = ''
    incomingFile.value = undefined
  })

  it('opens the question, and then the phone deletes its copy', async () => {
    phone.listener?.(FILE)
    await vi.waitFor(() => expect(phone.clear).toHaveBeenCalledOnce())
    expect(push).toHaveBeenCalledWith({ name: 'open-file' })
    expect(incomingFile.value?.name).toBe('ticket.pdf')
    expect(alert).not.toHaveBeenCalled()
  })

  it('waits until an open form is closed, so that no word is lost', async () => {
    document.body.innerHTML = '<div role="dialog"></div>'
    phone.listener?.(FILE)
    await vi.waitFor(() => expect(alert).toHaveBeenCalledOnce())
    await vi.advanceTimersByTimeAsync(5000)
    expect(push).not.toHaveBeenCalled()
    document.body.innerHTML = ''
    await vi.advanceTimersByTimeAsync(1000)
    await vi.waitFor(() => expect(push).toHaveBeenCalledOnce())
  })

  it('says it when a part of the file is missing', async () => {
    phone.listener?.({ ...FILE, size: 4 })
    await vi.waitFor(() => expect(push).toHaveBeenCalledOnce())
    expect(incomingFile.value).toBeUndefined()
  })
})
