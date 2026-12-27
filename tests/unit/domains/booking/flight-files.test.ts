import { describe, expect, it, vi } from 'vitest'
import type { PersistedBookingAttachment } from '@/domains/booking/models/persisted'
import { checkFlightFiles } from '@/domains/booking/services/flight-files'

const file = (name: string, size = 1): PersistedBookingAttachment => ({
  id: name,
  booking_id: 'booking',
  kind: 'document',
  filename: name,
  mime_type: name.endsWith('.pdf') ? 'application/pdf' : 'image/png',
  file_path: `booking/${name}`,
  size_bytes: size,
  created_at: '2027-01-01',
})
const blob = (size = 1): Blob =>
  Object.assign(new Blob(['x'.repeat(size)]), {
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(size)),
  })

function check(
  files: readonly PersistedBookingAttachment[],
  tools: Partial<Parameters<typeof checkFlightFiles>[1]> = {},
) {
  return checkFlightFiles(files, {
    read: () => Promise.resolve(blob()),
    prepare: () => Promise.resolve(true),
    progress: () => undefined,
    isStopped: () => false,
    ...tools,
  })
}

describe('the files of a trip before a flight', () => {
  it('are ready when each file is complete and each PDF has its font maps', async () => {
    const prepare = vi.fn(() => Promise.resolve(true))
    expect(
      await check([file('a.pdf'), file('photo.png')], { prepare }),
    ).toEqual({ missing: [], notReady: [] })
    expect(prepare).toHaveBeenCalledOnce()
  })

  it('names a lost file and a file with the wrong size', async () => {
    const read = (path: string) =>
      path.endsWith('gone.pdf')
        ? Promise.reject(new Error('gone'))
        : Promise.resolve(blob())
    const files = [file('gone.pdf'), file('short.pdf', 5), file('good.pdf')]
    expect(await check(files, { read })).toEqual({
      missing: ['gone.pdf', 'short.pdf'],
      notReady: [],
    })
  })

  it('names a PDF without its font maps and a PDF that does not open', async () => {
    const prepare = vi
      .fn<(ticket: Blob) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('It has a password.'))
      .mockResolvedValueOnce(true)
    const files = [file('japan.pdf'), file('locked.pdf'), file('good.pdf')]
    expect(await check(files, { prepare })).toEqual({
      missing: [],
      notReady: ['japan.pdf', 'locked.pdf'],
    })
  })

  it('opens one PDF at a time and counts each file', async () => {
    let open = 0
    let most = 0
    const prepare = async () => {
      most = Math.max(most, ++open)
      await Promise.resolve()
      open -= 1
      return true
    }
    const counts: number[] = []
    const files = Array.from({ length: 30 }, (_, index) => file(`${index}.pdf`))
    await check(files, { prepare, progress: (count) => counts.push(count) })
    expect(most).toBe(1)
    expect(counts).toEqual(Array.from({ length: 30 }, (_, index) => index + 1))
  })

  it('stops between two files and then has no answer', async () => {
    const prepare = vi.fn(() => Promise.resolve(true))
    const isStopped = () => prepare.mock.calls.length > 0
    const files = [file('a.pdf'), file('b.pdf')]
    expect(await check(files, { prepare, isStopped })).toBeUndefined()
    expect(prepare).toHaveBeenCalledOnce()
  })
})
