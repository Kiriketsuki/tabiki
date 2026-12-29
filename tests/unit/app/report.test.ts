import { afterEach, expect, it, vi } from 'vitest'
import { makeReport, withNote } from '@/app/report'
import { recordFault, recordTime } from '@/shared/report-log'
import { deleteTraces } from '@/shared/db/delete-traces'

const bad = 'Quillwhistle'
const unavailable = 'The list of faults is not available'

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
  await deleteTraces()
  document.head.replaceChildren()
})

it('uses the Settings version and fixed words for the device, never the user agent or a link', async () => {
  vi.stubEnv('VITE_APP_VERSION', '28 December 2026, 17936ef')
  vi.stubGlobal('navigator', {
    userAgent: 'iPhone OS 18_5 like Mac OS X Version/18.4 Safari/600.1 ' + bad,
    language: 'en-SG-x-' + bad,
    storage: { estimate: () => Promise.resolve({ usage: 8 * 1024 * 1024 }) },
  })
  vi.stubGlobal('screen', { width: 390, height: 844 })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-28T20:08:23Z'))
  document.head.innerHTML =
    '<meta name="tabiki-fault-page" content="index-ABC12345.js:45">'
  localStorage.setItem('tabiki:saved-map:' + bad, bad)
  recordFault('fault:page')
  recordTime('start', 1033)
  recordTime('start', 475)
  recordTime('save', 51)
  recordTime('save', 4)
  recordTime('map', 153)
  const report = await makeReport(null)
  expect(report).toContain('Version: 28 December 2026, 17936ef')
  expect(report).toContain('Web')
  expect(report).toContain('iOS 18')
  expect(report).toContain('Safari 18')
  expect(report).toContain('390 × 844')
  expect(report).toContain('Language: English')
  expect(report).toContain('Saved maps: 1')
  expect(report).toContain('8 MB')
  expect(report).toContain('Trips: unknown')
  expect(report).toContain('2026-12-28 20:08 UTC')
  expect(report).toContain('Page file failed')
  expect(report).toContain('index-ABC12345.js line 45')
  expect(report).toContain('Starts: 1.0 s, 0.5 s')
  expect(report).toContain('Saves: 0.05 s, 0.004 s')
  expect(report).toContain('Maps: 0.2 s')
  expect(report).not.toContain(bad)
  expect(fetch).not.toHaveBeenCalled()
  expect(withNote(report, '   ')).toBe(report)
  expect(withNote(report, 'My words.')).toBe(
    report + '\n\nWhat happened?\nMy words.',
  )
  expect(withNote(report, '!'.repeat(999))).toHaveLength(
    report.length + '\n\nWhat happened?\n'.length + 500,
  )
})

it('ignores unexpected columns and values and still gives a report without storage', async () => {
  vi.stubGlobal('navigator', {
    userAgent: bad,
    language: bad,
    storage: { estimate: () => Promise.resolve({ usage: bad }) },
  })
  vi.stubGlobal('screen', { width: bad, height: 400 })
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error(bad)
  })
  const report = await makeReport({
    execute: () =>
      Promise.resolve([
        {
          trips: bad,
          stops: {},
          bookings: 3,
          files: '552',
          name: bad,
        },
      ]),
  })
  expect(report).not.toContain(bad)
  expect(report).toContain('Bookings: 3')
  expect(report).toContain('Files: unknown')
  expect(report).toContain(unavailable)
})

it('keeps the report available if one store hangs and another fails', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', {
    userAgent: 'Android 15; wv) Chrome/128.0',
    language: 'en',
    storage: { estimate: () => new Promise(() => {}) },
  })
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  const report = makeReport({
    execute: () => Promise.reject(new Error(bad)),
  })
  await vi.advanceTimersByTimeAsync(2000)
  const text = await report
  expect(text).toContain('App')
  expect(text).toContain('Android 15')
  expect(text).toContain('Trips: unknown')
  expect(text).not.toContain(bad)
})

it('waits only once for a phone that cannot read the database', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  const done = vi.fn()
  const report = makeReport({
    execute: () => new Promise(() => {}),
  }).then(done)
  await vi.advanceTimersByTimeAsync(1600)
  expect(done).toHaveBeenCalledWith(expect.stringContaining('Trips: unknown'))
  await report
})

it('shows that a small store takes some space', async () => {
  vi.stubGlobal('navigator', {
    userAgent: '',
    language: 'en',
    storage: { estimate: () => Promise.resolve({ usage: 163840 }) },
  })
  expect(await makeReport(null)).toContain('Space in use: less than 1 MB')
})
