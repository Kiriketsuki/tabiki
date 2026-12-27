import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { forgetGoneTrips } from '@/domains/sharing/forget-followed'
import { withMapAccess } from '@/domains/map/services/saved-map'

const GONE = `shared-${'a'.repeat(32)}`
const KEPT = `shared-${'b'.repeat(32)}`
const OWN = 'portugal-sample'

/** Works like the real one: each entry is a property of the object. */
class FakeStorage {
  getItem(key: string): string | null {
    return (this as unknown as Record<string, string>)[key] ?? null
  }
  setItem(key: string, value: string): void {
    ;(this as unknown as Record<string, string>)[key] = value
  }
  removeItem(key: string): void {
    delete (this as unknown as Record<string, string>)[key]
  }
}

let storage: FakeStorage
let cacheNames: string[]
beforeEach(() => {
  storage = new FakeStorage()
  cacheNames = [GONE, KEPT, OWN].map((trip) => `tabiki-map-${trip}:1`)
  for (const trip of [GONE, KEPT, OWN]) {
    const map = JSON.stringify({ trip, stops: [`A stop of ${trip}`] })
    storage.setItem(`tabiki:saved-map:${trip}`, map)
    storage.setItem(`trkip:map:viewport:${trip}`, '{}')
  }
  const sheetDetentByTrip = { [GONE]: 'full', [KEPT]: 'full', [OWN]: 'full' }
  storage.setItem('trkip:preferences', JSON.stringify({ sheetDetentByTrip }))
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('caches', {
    keys: () => Promise.resolve([...cacheNames]),
    delete: (name: string) => {
      cacheNames = cacheNames.filter((each) => each !== name)
      return Promise.resolve(true)
    },
  })
  setActivePinia(createPinia())
})
afterEach(() => vi.unstubAllGlobals())

const everything = () => JSON.stringify([Object.entries(storage), cacheNames])

it('clears each trace of a followed trip that is gone, and nothing else', async () => {
  const before = everything()
  await forgetGoneTrips(new Set([KEPT]))
  expect(everything()).not.toContain(GONE)
  const count = (text: string, id: string) => text.split(id).length
  for (const trip of [KEPT, OWN]) {
    expect(count(everything(), trip)).toBe(count(before, trip))
  }
})

it('waits for a map that still saves, and clears it the next time', async () => {
  await withMapAccess(GONE, () => forgetGoneTrips(new Set([KEPT])))
  expect(everything()).toContain(`tabiki:saved-map:${GONE}`)
  await forgetGoneTrips(new Set([KEPT]))
  expect(everything()).not.toContain(GONE)
})
