import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LostTripLine from '@/domains/trip-data/components/LostTripLine.vue'
import { backupTurns } from '@/domains/trip-data/adapters/backup-file'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { deleteTraces, noteDelete } from '@/shared/db/delete-traces'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'

const forgets = vi.fn()
vi.mock('@/app/lost-trips', () => ({ browserThatForgets: () => forgets() }))

const DAY = 24 * 60 * 60_000
const trip = (stops: number, bookings = 0, id = 'lisbon', date = 'monday') =>
  ({
    trip: { id, created_at: 'monday', updated_at: date },
    items: Array.from({ length: stops }, () => ({})),
    bookings: Array.from({ length: bookings }, () => ({})),
  }) as unknown as FullTrip

/** As after a backup that holds these trips. */
function saveBackup(...ids: string[]): void {
  localStorage.setItem('tabiki.lastBackup', String(Date.now()))
  localStorage.setItem(
    'tabiki.lastBackupTrips',
    JSON.stringify(
      ids.map((id) => ({ id, name: id, date: 'monday', link: null })),
    ),
  )
  backupTurns.value += 1
}

async function open(full = trip(3)) {
  const line = mount(LostTripLine, {
    props: { trip: full },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
  await flushPromises()
  return line
}

describe('Issue 538: the line about a browser that deletes the trips', () => {
  beforeEach(() => {
    stubLocalStorage()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T20:00Z') })
    forgets.mockReset().mockResolvedValue('Safari')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('leads a person without a backup to Settings', async () => {
    const line = await open()
    expect(line.text()).toContain(
      'Safari can delete your trips after some weeks without a visit, so save a backup.',
    )
    expect(line.findComponent(RouterLinkStub).props('to')).toBe('/settings')
  })

  it.each([
    ['two stops', trip(2), false],
    ['three stops', trip(3), true],
    ['one booking', trip(0, 1), true],
  ])('counts what a person would lose: %s', async (_name, full, isShown) => {
    expect((await open(full)).text() !== '').toBe(isShown)
  })

  it('says nothing in a browser that keeps the trips', async () => {
    forgets.mockResolvedValue(null)
    expect((await open()).text()).toBe('')
  })

  it('stays away after a backup, also when the days go by', async () => {
    const line = await open()
    saveBackup('lisbon')
    await flushPromises()
    expect(line.text()).toBe('')
    for (const days of [1, 6, 7, 8, 40]) {
      vi.setSystemTime(new Date('2027-01-10T20:00Z').getTime() + days * DAY)
      expect((await open()).text()).toBe('')
    }
  })

  it('comes for a trip that the backup lacks', async () => {
    saveBackup('porto')
    for (const days of [0, 6, 8]) {
      vi.setSystemTime(new Date('2027-01-10T20:00Z').getTime() + days * DAY)
      expect((await open()).text()).toContain('Safari can delete')
    }
  })

  it('comes for a changed trip only a week after the backup', async () => {
    saveBackup('lisbon')
    const changed = trip(4, 0, 'lisbon', 'tuesday')
    vi.setSystemTime(Date.now() + 6 * DAY)
    expect((await open(changed)).text()).toBe('')
    vi.setSystemTime(Date.now() + DAY)
    expect((await open(changed)).text()).toContain('Safari can delete')
  })

  it('comes for a new trip after the delete of all trips', async () => {
    saveBackup('lisbon')
    vi.setSystemTime(Date.now() + DAY)
    noteDelete()
    await deleteTraces()
    // The storage of this test cannot list its notes, so the delete skips this one.
    localStorage.removeItem('tabiki.lastBackupTrips')
    // The backup file is still there, but nobody knows its trips any more.
    expect(localStorage.getItem('tabiki.lastBackup')).not.toBeNull()
    expect((await open()).text()).toContain('Safari can delete')
    vi.setSystemTime(Date.now() + DAY)
    saveBackup('lisbon')
    expect((await open()).text()).toBe('')
  })

  it('waits a week after a backup that has no list', async () => {
    localStorage.setItem('tabiki.lastBackup', String(Date.now()))
    expect((await open()).text()).toBe('')
    vi.setSystemTime(Date.now() + 7 * DAY)
    expect((await open()).text()).toContain('Safari can delete')
  })

  it('counts the made-up trip only after a change', async () => {
    const example = (date: string) => trip(9, 2, 'example-portugal', date)
    expect((await open(example('monday'))).text()).toBe('')
    expect((await open(example('tuesday'))).text()).toContain('Safari can')
  })

  it('goes away for good with one tap', async () => {
    const line = await open()
    await line.find('button').trigger('click')
    expect(line.text()).toBe('')
    expect((await open(trip(9, 2, 'porto'))).text()).toBe('')
  })
})
