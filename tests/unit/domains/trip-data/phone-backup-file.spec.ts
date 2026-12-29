import { File } from 'node:buffer'
import { saveFile } from '@/shared/save-file'
import { forgetUnconfirmedBackup } from '@/domains/trip-data/adapters/backup-notes'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  backupTurns,
  keepContents,
  lastBackup,
  lastContents,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'

const phone = vi.hoisted(() => ({
  beginExport: vi.fn(),
  appendExport: vi.fn(),
  saveExport: vi.fn(),
  discardExport: vi.fn(),
}))
vi.mock('@capacitor/core', () => ({
  registerPlugin: () => phone,
}))

const previous = [{ id: 'old', name: 'Old', date: '2025-01-01', link: null }]
const trips = [
  { id: 'sample', name: 'Portugal', date: '2026-01-01', link: null },
]
const share = vi.fn()
const click = vi.fn()
let turn: number

beforeEach(() => {
  vi.stubGlobal('File', File)
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  vi.stubGlobal('navigator', { canShare: () => true, share })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click)
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:sample',
    }),
  )
  localStorage.setItem('tabiki.lastBackup', '12345')
  localStorage.setItem('tabiki.confirmedBackup', '12345')
  localStorage.setItem('tabiki.lastBackupTrips', JSON.stringify(previous))
  turn = backupTurns.value
  phone.beginExport.mockResolvedValue(undefined)
  phone.appendExport.mockResolvedValue(undefined)
  phone.discardExport.mockResolvedValue(undefined)
})

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function unchanged() {
  expect(lastBackup()).toBe(12345)
  expect(lastContents()).toEqual(previous)
  expect(backupTurns.value).toBe(turn)
  expect(share).not.toHaveBeenCalled()
  expect(click).not.toHaveBeenCalled()
}

it('discards only unconfirmed phone notes on the next start', () => {
  forgetUnconfirmedBackup()
  unchanged()
  localStorage.removeItem('tabiki.confirmedBackup')
  vi.stubGlobal('Capacitor', { isNativePlatform: () => false })
  forgetUnconfirmedBackup()
  unchanged()
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  forgetUnconfirmedBackup()
  expect(localStorage.getItem('tabiki.lastBackup')).toBeNull()
  expect(localStorage.getItem('tabiki.lastBackupTrips')).toBeNull()
  expect(lastBackup()).toBeNull()
  expect(lastContents()).toBeNull()
})

it('ignores the old notes even if storage refuses to remove them', () => {
  localStorage.removeItem('tabiki.confirmedBackup')
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new Error('Read only')
  })
  forgetUnconfirmedBackup()
  expect(lastBackup()).toBeNull()
  expect(lastContents()).toBeNull()
})

it('keeps the old date when Android has no share menu and the person cancels', async () => {
  vi.stubGlobal('navigator', {})
  phone.saveExport.mockResolvedValue({ result: 'cancelled' })
  const result = await saveBackup(new Uint8Array([1]))
  unchanged()
  expect(result).toBe('cancelled')
  expect(phone.discardExport).toHaveBeenCalledOnce()
})

it('waits for a complete save even when the iPhone offers to share', async () => {
  const reply = Promise.withResolvers<{ result: string }>()
  phone.saveExport.mockReturnValue(reply.promise)
  const bytes = new Uint8Array(3 * 256 * 1024 + 5)
  bytes.set([1, 2, 3, 4, 5, 6], bytes.length - 6)
  const saving = saveBackup(keepContents(bytes, trips))
  await vi.waitFor(() => expect(phone.saveExport).toHaveBeenCalledOnce())
  unchanged()
  const { id } = phone.beginExport.mock.calls[0][0] as { id: string }
  expect(phone.beginExport).toHaveBeenCalledWith({
    id,
    name: expect.stringMatching(/^tabiki-\d{4}-\d\d-\d\d\.zip$/),
    type: 'application/zip',
    size: bytes.length,
  })
  expect(phone.appendExport).toHaveBeenCalledTimes(2)
  const joined = phone.appendExport.mock.calls.map(([part]) => {
    expect(part.id).toBe(id)
    return Buffer.from(part.piece, 'base64')
  })
  expect(Buffer.concat(joined).equals(bytes)).toBe(true)
  expect(phone.saveExport).toHaveBeenCalledWith({ id })
  expect(phone.discardExport).not.toHaveBeenCalled()
  reply.resolve({ result: 'saved' })
  expect(await saving).toBe('saved')
  forgetUnconfirmedBackup()
  expect(lastBackup()).toBeGreaterThan(12345)
  expect(lastContents()).toEqual(trips)
  expect(backupTurns.value).toBe(turn + 1)
  expect(phone.discardExport).toHaveBeenCalledWith({ id })
})

it('saves a single trip without moving the reminder for all trips', async () => {
  phone.saveExport.mockResolvedValue({ result: 'saved' })
  expect(await saveBackup(new Uint8Array([1]), 'trip')).toBe('saved')
  expect(phone.beginExport).toHaveBeenCalledWith(
    expect.objectContaining({
      name: expect.stringMatching(/^tabiki-trip-.*\.zip$/),
    }),
  )
  unchanged()
})

it.each([
  ['folder/../ticket.pdf', 'ticket.pdf'],
  ['folder\\ticket\n.pdf', 'ticket.pdf'],
  ['..', 'ticket'],
  ['搭乗券.pdf', '搭乗券.pdf'],
  ['two..parts.pdf', 'two.parts.pdf'],
])('offers only a plain file name for %j', async (name, safe) => {
  phone.saveExport.mockResolvedValue({ result: 'cancelled' })
  await saveFile(
    new File([], 'file', { type: 'application/pdf' }) as unknown as Blob,
    name,
  )
  expect(phone.beginExport).toHaveBeenCalledWith(
    expect.objectContaining({ name: safe }),
  )
  unchanged()
})

it.each([
  ['x'.repeat(400) + '.pdf', 'x'.repeat(251) + '.pdf'],
  ['搭乗券'.repeat(50) + '.pdf', '搭乗券'.repeat(27) + '搭乗.pdf'],
  ['𠮷'.repeat(90) + '.PDF', '𠮷'.repeat(62) + '.PDF'],
  ['x'.repeat(250) + '.part.pdf', 'x'.repeat(250) + '.pdf'],
  ['y'.repeat(300), 'y'.repeat(255)],
  ['z'.repeat(251) + '.pdf', 'z'.repeat(251) + '.pdf'],
  ['.' + ' '.repeat(270) + 'ticket.pdf', 'ticket.pdf'],
  ['.' + ' '.repeat(270) + 'ticket', 'ticket'],
  ['. '.repeat(135) + 'ticket.pdf', 'ticket.pdf'],
  ['Pass. ' + ' '.repeat(270) + 'ticket.pdf', 'Pass.pdf'],
])(
  'keeps the ending of a long ticket name on the phone, case %#',
  async (name, safe) => {
    phone.saveExport.mockResolvedValue({ result: 'cancelled' })
    await saveFile(new File([], 'file') as unknown as Blob, name)
    expect(phone.beginExport).toHaveBeenCalledWith(
      expect.objectContaining({ name: safe }),
    )
    unchanged()
  },
)

it('still offers a ticket with an unusual type from an import', async () => {
  phone.saveExport.mockResolvedValue({ result: 'cancelled' })
  await saveFile(new File([], 'ticket.txt') as unknown as Blob, 'ticket.txt', {
    type: 'text/plain; charset=utf-8',
  })
  expect(phone.beginExport).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'application/octet-stream' }),
  )
  unchanged()
})

it('does not turn a missing save dialog into a browser download', async () => {
  phone.saveExport.mockRejectedValue(new Error('private folder/ticket.pdf'))
  await expect(saveBackup(new Uint8Array([1]))).rejects.toThrow(
    'The phone could not save the file.',
  )
  unchanged()
})

it.each(['beginExport', 'appendExport', 'saveExport'] as const)(
  'keeps the earlier backup and clears the pieces when %s fails',
  async (step) => {
    phone[step].mockRejectedValue({ code: 'NO_SPACE' })
    await expect(saveBackup(new Uint8Array([1]))).rejects.toThrow(/space/i)
    unchanged()
    expect(phone.discardExport).toHaveBeenCalledOnce()
    if (step === 'beginExport')
      expect(phone.appendExport).not.toHaveBeenCalled()
    if (step !== 'saveExport') expect(phone.saveExport).not.toHaveBeenCalled()
  },
)

it.each([undefined, {}, { result: 'download' }, { result: 'interrupted' }])(
  'refuses an unconfirmed reply %j',
  async (answer) => {
    phone.saveExport.mockResolvedValue(answer)
    await expect(saveBackup(new Uint8Array([1]))).rejects.toThrow()
    unchanged()
    expect(phone.discardExport).toHaveBeenCalledOnce()
  },
)
