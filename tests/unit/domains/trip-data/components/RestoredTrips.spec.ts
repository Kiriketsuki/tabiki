import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RestoredTrips from '@/domains/trip-data/components/RestoredTrips.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupService } from '@/domains/trip-data/services/backup-service'

const phone = vi.hoisted(() => ({
  wasRestored: true,
  missing: {} as Record<string, string[]>,
  isBroken: false,
  forget: vi.fn(() => Promise.resolve()),
}))
vi.mock('@/shared/phone-backup', () => ({
  phoneBackupState: () =>
    Promise.resolve({ wasRestored: phone.wasRestored, copy: 'possible' }),
  forgetRestore: phone.forget,
}))
vi.mock('@/domains/trip-data/services/file-copies', () => ({
  findMissingFiles: (_db: unknown, id: string) =>
    phone.isBroken
      ? Promise.reject(new Error('The database does not answer.'))
      : Promise.resolve(phone.missing[id] ?? []),
}))

async function open() {
  const page = mount(RestoredTrips, {
    props: { tripIds: ['first', 'second'] },
    global: { provide: { [DB_KEY as symbol]: {} } },
  })
  await flushPromises()
  return page
}

describe('The first screen after the phone brought the trips back', () => {
  beforeEach(() => {
    phone.wasRestored = true
    phone.missing = {}
    phone.isBroken = false
    phone.forget.mockClear()
  })

  it('names each missing ticket of all trips', async () => {
    phone.missing = { first: ['flight.pdf'], second: ['hotel.pdf'] }
    const page = await open()
    expect(page.get('h2').text()).toBe('Your trips are back')
    expect(page.get('[role=alert]').text()).toContain('2 tickets are missing.')
    expect(page.findAll('li').map((line) => line.text())).toEqual([
      'flight.pdf',
      'hotel.pdf',
    ])
  })

  it.each([
    { count: 1, left: [], words: 'No ticket is missing.' },
    { count: 0, left: ['flight.pdf'], words: 'holds none of these tickets' },
  ])('takes $count tickets from a backup file', async (test) => {
    phone.missing = { first: ['flight.pdf'] }
    vi.spyOn(BackupService.prototype, 'bringMissingFiles').mockImplementation(
      () => {
        phone.missing = { first: test.left }
        return Promise.resolve(test.count)
      },
    )
    const page = await open()
    const input = page.get('input')
    Object.defineProperty(input.element, 'files', {
      value: [{ arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) }],
    })
    await input.trigger('change')
    await flushPromises()
    expect(page.text()).toContain(test.words)
    expect(phone.forget).not.toHaveBeenCalled()
  })

  it('shows the shorter list when the phone gets full on the way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    phone.missing = { first: ['flight.pdf', 'hotel.pdf'] }
    vi.spyOn(BackupService.prototype, 'bringMissingFiles').mockImplementation(
      () => {
        phone.missing = { first: ['hotel.pdf'] }
        return Promise.reject(new Error('No space left on device'))
      },
    )
    const page = await open()
    const input = page.get('input')
    Object.defineProperty(input.element, 'files', {
      value: [{ arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) }],
    })
    await input.trigger('change')
    await flushPromises()
    expect(page.findAll('li').map((line) => line.text())).toEqual(['hotel.pdf'])
    expect(page.findAll('[role=alert]')).toHaveLength(2)
  })

  it('takes another file after it could not read the list again', async () => {
    phone.missing = { first: ['flight.pdf'] }
    const bring = vi
      .spyOn(BackupService.prototype, 'bringMissingFiles')
      .mockResolvedValue(1)
    bring.mockClear()
    const page = await open()
    const input = page.get('input')
    Object.defineProperty(input.element, 'files', {
      value: [{ arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) }],
    })
    phone.isBroken = true
    await input.trigger('change')
    await flushPromises()
    await input.trigger('change')
    await flushPromises()
    expect(bring).toHaveBeenCalledTimes(2)
  })

  it('says it when no ticket is missing, and stays closed after Done', async () => {
    const page = await open()
    expect(page.text()).toContain('No ticket is missing.')
    await page.get('button').trigger('click')
    expect(phone.forget).toHaveBeenCalledOnce()
    expect(page.find('h2').exists()).toBe(false)
  })

  it('says nothing on a phone that brought nothing back', async () => {
    phone.wasRestored = false
    phone.missing = { first: ['flight.pdf'] }
    expect((await open()).find('h2').exists()).toBe(false)
  })
})
