import { afterEach, expect, it, vi } from 'vitest'
import {
  checkMaps,
  checkSession,
  sampleSession,
} from '@test/app/walk/sample-storage'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('fails before a delete if a cache came back without its tile', async () => {
  const first = 'portugal-sample'
  const second = 'second'
  const cache = (trip: string) => 'tabiki-map-' + trip + ':sample'
  const key = (trip: string) => 'tabiki:saved-map:' + trip
  const entries = new Map<string, string>()
  const names = new Set<string>()
  for (const trip of [first, second]) {
    localStorage.setItem(
      key(trip),
      JSON.stringify({ trip, cache: cache(trip) }),
    )
    names.add(cache(trip))
    entries.set(cache(trip), trip)
  }
  const open = vi.fn()
  vi.stubGlobal('caches', {
    keys: () => [...names, 'unrelated'],
    open,
    match(_url: string, { cacheName }: { cacheName: string }) {
      const body = entries.get(cacheName)
      if (!body) return
      return new Response(body, {
        headers: { 'Content-Length': String(body.length) },
      })
    },
  })

  await checkMaps('both')
  entries.delete(cache(second))
  await expect(checkMaps('both')).rejects.toThrow('Wrong tile for second')
  entries.set(cache(second), 'xxxxxx')
  await expect(checkMaps('both')).rejects.toThrow('Wrong tile for second')
  entries.set(cache(second), second)
  names.delete(cache(first))
  await expect(checkMaps('both')).rejects.toThrow('Missing cache')
  names.add(cache(first))
  localStorage.removeItem(key(first))
  await expect(checkMaps('second')).rejects.toThrow('A map cache stayed')
  names.delete(cache(first))
  await checkMaps('second')
  await expect(checkMaps('none')).rejects.toThrow('The map record stayed')
  expect(open).not.toHaveBeenCalled()
})

it('checks the backup list and the empty sign-in separately', () => {
  vi.stubGlobal('navigator', { onLine: true })
  expect(sampleSession).toThrow('flight mode')
  checkSession(false)
  vi.stubGlobal('navigator', { onLine: false })
  for (const name of ['tabiki.lastBackupTrips', 'tabiki:planner-session']) {
    sampleSession()
    checkSession(true)
    localStorage.removeItem(name)
    expect(() => checkSession(true)).toThrow()
    expect(() => checkSession(false)).toThrow()
  }
})
