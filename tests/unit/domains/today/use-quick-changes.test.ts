import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { useQuickChanges } from '@/domains/today/composables/use-quick-changes'
import type { QuickChanges } from '@/domains/today/composables/use-quick-changes'
import { skipChange } from '@/domains/today/quick-change-plan'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { FULL_MESSAGE } from '@/shared/db/storage-full'
import { sampleDevice } from '@test/helpers/backup-device'
import { sampleTrip } from '@test/helpers/sample-trip'

const skipTiles = skipChange(sampleTrip(), 'tile-shop')
const reload = vi.fn(() => Promise.resolve())

let phone: Awaited<ReturnType<typeof sampleDevice>>
let changes: QuickChanges
let today: string

/** SQLite then refuses the next write with this message. */
function refuseWrites(message: string): void {
  phone.sql.exec(`CREATE TRIGGER broken BEFORE UPDATE ON items
    BEGIN SELECT RAISE(ABORT, '${message}'); END`)
}

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  reload.mockClear()
  phone = await sampleDevice()
  today = '2027-05-13'
  mount(
    defineComponent({
      setup() {
        changes = useQuickChanges({
          tripId: 'portugal-sample',
          date: () => today,
          reload,
        })
        return () => null
      },
    }),
    { global: { provide: { [DB_KEY as symbol]: phone.db } } },
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  phone.sql.close()
})

describe('a quick change on the screen', () => {
  it('reads the trip again, and offers undo', async () => {
    expect(await changes.save(skipTiles)).toBe(true)
    expect(reload).toHaveBeenCalledOnce()
    expect(changes.bar.value).toEqual({ text: 'Skipped.', canUndo: true })
    expect(changes.lastChange.value).toBe('Buy hand-painted tiles skipped')
    await changes.undo()
    expect(changes.bar.value?.text).toBe('The change is undone.')
    expect(changes.lastChange.value).toBeUndefined()
  })

  it('keeps Undo after a skip until the next tap on the page', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await changes.save(skipTiles)
    window.dispatchEvent(new Event('click'))
    vi.advanceTimersByTime(60_000)
    expect(changes.bar.value?.text).toBe('Skipped.')
    window.dispatchEvent(new Event('click'))
    expect(changes.bar.value).toBeUndefined()
    vi.useRealTimers()
  })

  it('takes the bar of another change away after ten seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await changes.save({ ...skipTiles, keepsUndo: undefined })
    vi.advanceTimersByTime(9_999)
    expect(changes.bar.value).toBeDefined()
    vi.advanceTimersByTime(1)
    expect(changes.bar.value).toBeUndefined()
    vi.useRealTimers()
  })

  it('says that the phone is full, as every other form does', async () => {
    refuseWrites('database or disk is full')
    expect(await changes.save(skipTiles)).toBe(false)
    expect(changes.error.value).toBe(FULL_MESSAGE)
    expect(changes.bar.value).toBeUndefined()
    expect(changes.busy.value).toBe(false)
  })

  it('has plain words for another failure', async () => {
    refuseWrites('something odd')
    await changes.save(skipTiles)
    expect(changes.error.value).toBe(
      'Tabiki could not save the change. Try again.',
    )
  })

  it('reads the trip again when another window changed it', async () => {
    const read = PlanSnapshotRepository.prototype.stopsOfTrip
    vi.spyOn(
      PlanSnapshotRepository.prototype,
      'stopsOfTrip',
    ).mockImplementation(async function (this: PlanSnapshotRepository, trip) {
      const stops = await read.call(this, trip)
      phone.sql.exec("UPDATE items SET name = 'New' WHERE id = 'castle'")
      return stops
    })
    expect(await changes.save(skipTiles)).toBe(false)
    expect(reload).toHaveBeenCalledOnce()
    expect(changes.error.value).toBe(
      'The plan changed in another window. Check the times and try again.',
    )
  })

  it('shows a failed undo in the bar and keeps the change', async () => {
    await changes.save(skipTiles)
    refuseWrites('something odd')
    await changes.undo()
    expect(changes.bar.value).toEqual({
      text: 'Tabiki could not save the change. Try again.',
      canUndo: true,
    })
    expect(changes.lastChange.value).toBe('Buy hand-painted tiles skipped')
  })
})
