import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { deleteTraces } from '@/shared/db/delete-traces'
import { recordFault, recordTime, reportLog } from '@/shared/report-log'

const key = 'tabiki:report'

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await deleteTraces()
  document.head.replaceChildren()
  vi.useRealTimers()
})

it('retains only the last 20 faults and the last three times of each kind', async () => {
  for (let i = 1; i <= 22; i++) {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 28, 1, i)))
    recordFault('fault:map')
    recordTime('start', i + 0.9)
    recordTime('save', i + 100)
    recordTime('map', i + 200)
  }
  const log = reportLog()!
  expect(log.faults).toHaveLength(20)
  expect(log.faults[0].when).toBe(Date.UTC(2026, 11, 28, 1, 3))
  expect(log.faults.at(-1)?.when).toBe(Date.UTC(2026, 11, 28, 1, 22))
  expect(log.start).toEqual([21, 22, 23])
  expect(log.save).toEqual([120, 121, 122])
  expect(log.map).toEqual([220, 221, 222])
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(log)
  recordTime('save', 300)
  await deleteTraces()
  await vi.runAllTimersAsync()
  window.dispatchEvent(new Event('pagehide'))
  expect(localStorage.getItem(key)).toBeNull()
  expect(reportLog()).toEqual({ faults: [], start: [], save: [], map: [] })
})

it('uses only the place in this build and discards foreign fields when it reads and writes', () => {
  document.head.innerHTML =
    '<meta name="tabiki-fault-map" content="index-ABC12345.js:42">'
  recordFault('fault:map')
  const entry = reportLog()!.faults[0]
  expect(entry).toEqual({
    code: 'map',
    when: Date.now(),
    place: 'index-ABC12345.js:42',
  })
  const bad = 'Quillwhistle'
  localStorage.setItem(
    key,
    JSON.stringify({
      faults: [
        {
          ...entry,
          place: 'Quillwhistle-ABC12345.js:42',
          message: bad,
          stack: bad,
        },
        { ...entry, code: bad },
        { ...entry, code: 'toString' },
        { ...entry, when: bad },
        { ...entry, when: 1e43 },
        null,
      ],
      start: [bad, {}, 2, -1],
      save: [bad],
      map: bad,
      notes: bad,
    }),
  )
  // @ts-expect-error Neither a caller nor a damaged store can add a new code.
  recordFault('fault:Quillwhistle')
  // @ts-expect-error The writer has no argument for a message, a stack or a path.
  recordFault('fault:map', bad)
  expect(reportLog()?.faults).toHaveLength(2)
  expect(reportLog()?.start).toEqual([2])
  expect(localStorage.getItem(key)).not.toContain(bad)
})

it('collects a burst of saves in one small write and keeps it when the page goes away', () => {
  const write = vi.spyOn(Storage.prototype, 'setItem')
  for (let i = 0; i < 100; i++) recordTime('save', i)
  expect(write).not.toHaveBeenCalled()
  window.dispatchEvent(new Event('pagehide'))
  expect(write).toHaveBeenCalledTimes(1)
  expect(reportLog()?.save).toEqual([97, 98, 99])
})

it('leaves the app working when the phone is full or storage refuses access', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Quillwhistle', 'QuotaExceededError')
  })
  recordFault('fault:save')
  recordTime('start', 25)
  expect(reportLog()).toBeNull()
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Quillwhistle', 'SecurityError')
  })
  recordFault('fault:save')
  expect(reportLog()).toBeNull()
})

it('can write again after a damaged list', () => {
  localStorage.setItem(key, '{"faults":[{"message":"Quillwhistle')
  expect(reportLog()).toBeNull()
  recordFault('fault:map')
  expect(reportLog()?.faults.map((fault) => fault.code)).toEqual(['map'])
  expect(localStorage.getItem(key)).not.toContain('Quillwhistle')
})

it('deletes the list even if the browser refuses the session store', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  recordFault('fault:map')
  expect(localStorage.getItem(key)).toBeTruthy()
  vi.stubGlobal('sessionStorage', {
    clear() {
      throw new Error('Blocked')
    },
  })
  await deleteTraces()
  expect(localStorage.getItem(key)).toBeNull()
})
