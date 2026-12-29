import { afterEach, expect, it, vi } from 'vitest'
import {
  checkMaps,
  checkSession,
  sampleSession,
  saveMaps,
} from '@test/app/walk/sample-storage'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('writes two different tiles at least 300 ms apart in each fresh cache', async () => {
  vi.stubGlobal('navigator', { onLine: false })
  const kept = new Map<string, { at: number; url: string; reply: Response }[]>()
  const open = vi.fn((name: string) => {
    const puts: { at: number; url: string; reply: Response }[] = []
    kept.set(name, puts)
    return Promise.resolve({
      put(url: string, reply: Response) {
        puts.push({ at: Date.now(), url, reply })
        return Promise.resolve()
      },
    })
  })
  vi.stubGlobal('caches', { open })
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  try {
    const saving = saveMaps()
    await vi.runAllTimersAsync()
    await saving
  } finally {
    vi.useRealTimers()
  }
  expect(open).toHaveBeenCalledTimes(2)
  const bodies = new Set<string>()
  for (const trip of ['portugal-sample', 'second']) {
    const note = JSON.parse(localStorage.getItem('tabiki:saved-map:' + trip)!)
    const puts = kept.get(note.cache)!
    expect(puts).toHaveLength(2)
    expect(puts[1].at - puts[0].at).toBeGreaterThanOrEqual(300)
    expect(note.tiles).toEqual(['0/0/0', '1/1/0'])
    expect(puts.map((p) => new URL(p.url).pathname)).toEqual([
      '/__map/0/0/0',
      '/__map/1/1/0',
    ])
    const lengths: number[] = []
    for (const put of puts) {
      const body = await put.reply.text()
      bodies.add(body)
      lengths.push(body.length)
      expect(put.reply.headers.get('Content-Length')).toBe(String(body.length))
    }
    expect(note.lengths).toEqual(lengths)
    expect(note.storageBytes).toBe(lengths[0] + lengths[1])
    expect(note.downloadBytes).toBe(note.storageBytes)
  }
  expect(bodies.size).toBe(4)
})

it.each(['0/0/0', '1/1/0'])(
  'checks each reply before a delete without creating a missing cache (%s)',
  async (coordinate) => {
    const first = 'portugal-sample'
    const second = 'second'
    const cache = (trip: string) => 'tabiki-map-' + trip + ':sample'
    const key = (trip: string) => 'tabiki:saved-map:' + trip
    const tile = (body: string, status = 200, size = body.length) =>
      new Response(body, {
        status,
        headers: { 'Content-Length': String(size) },
      })
    const entries = new Map<string, Response>()
    const names = new Set<string>()
    const target = cache(second) + '/' + coordinate
    const expected = coordinate === '0/0/0' ? second : second + '-hill'
    for (const trip of [first, second]) {
      const tiles = ['0/0/0', '1/1/0']
      localStorage.setItem(
        key(trip),
        JSON.stringify({
          trip,
          cache: cache(trip),
          tiles,
          lengths: [trip.length, trip.length + 5],
        }),
      )
      names.add(cache(trip))
      entries.set(cache(trip) + '/0/0/0', tile(trip))
      entries.set(cache(trip) + '/1/1/0', tile(trip + '-hill'))
    }
    const open = vi.fn()
    const match = vi.fn((url: string, { cacheName }: { cacheName: string }) => {
      const path = new URL(url).pathname.slice('/__map'.length)
      return entries.get(cacheName + path)?.clone()
    })
    vi.stubGlobal('caches', {
      keys: () => [...names, 'unrelated'],
      open,
      match,
    })
    await checkMaps('original')
    expect(match).toHaveBeenCalledTimes(4)
    entries.delete(target)
    await expect(checkMaps('original')).rejects.toThrow(
      'Missing tile for second',
    )
    for (const status of [201, 503]) {
      entries.set(target, tile(expected, status))
      await expect(checkMaps('original')).rejects.toThrow(
        'Failed tile for second',
      )
    }
    entries.set(target, tile(expected, 200, expected.length - 1))
    await expect(checkMaps('original')).rejects.toThrow(
      'Wrong tile length for second',
    )
    for (const body of ['x'.repeat(expected.length), '\uFEFF' + expected]) {
      entries.set(target, tile(body, 200, expected.length))
      await expect(checkMaps('original')).rejects.toThrow(
        'Wrong tile bytes for second',
      )
    }
    entries.set(target, tile(expected))
    names.delete(cache(first))
    await expect(checkMaps('original')).rejects.toThrow('Missing cache')
    names.add(cache(first))
    localStorage.removeItem(key(first))
    await expect(checkMaps('second')).rejects.toThrow('A map cache stayed')
    names.delete(cache(first))
    await checkMaps('second')
    entries.delete(target)
    await expect(checkMaps('second')).rejects.toThrow('Missing tile for second')
    await expect(checkMaps('none')).rejects.toThrow('The map record stayed')
    expect(open).not.toHaveBeenCalled()
  },
)

function samplePhone() {
  let choice = { revision: crypto.randomUUID(), generation: '0', signInId: '-' }
  const phone = {
    choices: () => Promise.resolve(choice),
    choose({ revision, signInId }: { revision: string; signInId: string }) {
      if (revision !== choice.revision) throw new Error('The choice changed.')
      choice = { ...choice, revision: crypto.randomUUID(), signInId }
      return Promise.resolve(choice)
    },
    remove() {
      choice = {
        revision: crypto.randomUUID(),
        generation: crypto.randomUUID(),
        signInId: '-',
      }
    },
  }
  return phone
}

it('checks the empty test sign-in against the phone and keeps the backup date', async () => {
  const phone = samplePhone()
  vi.stubGlobal('navigator', { onLine: true })
  await expect(sampleSession(phone)).rejects.toThrow('flight mode')
  vi.stubGlobal('navigator', { onLine: false })
  await sampleSession(phone)
  await checkSession(true, phone)
  const saved = JSON.parse(localStorage.getItem('tabiki:planner-session')!)
  expect(saved).toEqual({
    plannerId: 'sample',
    email: '',
    signInId: (await phone.choices()).signInId,
    refreshToken: '',
  })
  expect(saved.signInId).not.toBe('-')
  for (const name of ['tabiki.lastBackupTrips', 'tabiki:planner-session']) {
    const value = localStorage.getItem(name)!
    localStorage.removeItem(name)
    await expect(checkSession(true, phone)).rejects.toThrow()
    localStorage.setItem(name, value)
  }
  const earlier = await phone.choices()
  await phone.choose({
    revision: earlier.revision,
    signInId: crypto.randomUUID(),
  })
  await expect(checkSession(true, phone)).rejects.toThrow()
  phone.remove()
  for (const name of ['tabiki.lastBackupTrips', 'tabiki:planner-session']) {
    localStorage.removeItem(name)
  }
  await checkSession(false, phone)
  await expect(
    checkSession(false, { ...phone, choices: () => Promise.resolve(earlier) }),
  ).rejects.toThrow()
  for (const name of ['tabiki.lastBackupTrips', 'tabiki:planner-session']) {
    localStorage.setItem(name, '')
    await expect(checkSession(false, phone)).rejects.toThrow()
    localStorage.removeItem(name)
  }
  for (const name of ['tabiki.lastBackup', 'tabiki.confirmedBackup']) {
    const value = localStorage.getItem(name)!
    localStorage.removeItem(name)
    await expect(checkSession(false, phone)).rejects.toThrow()
    localStorage.setItem(name, value)
  }
})

it('does not write a page sign-in if the phone cannot confirm it', async () => {
  vi.stubGlobal('navigator', { onLine: false })
  const phone = samplePhone()
  const full = () => Promise.resolve({ full: true as const })
  for (const bridge of [
    { ...phone, choices: full },
    { ...phone, choose: full },
    { ...phone, choose: phone.choices },
  ]) {
    await expect(sampleSession(bridge)).rejects.toThrow()
    expect(localStorage.getItem('tabiki:planner-session')).toBeNull()
  }
})
