import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RestoredTrips from '@/domains/trip-data/components/RestoredTrips.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'

const phone = vi.hoisted(() => ({
  wasRestored: true,
  missing: {} as Record<string, string[]>,
  forget: vi.fn(() => Promise.resolve()),
}))
vi.mock('@/shared/phone-backup', () => ({
  phoneBackupState: () =>
    Promise.resolve({ wasRestored: phone.wasRestored, copy: 'possible' }),
  forgetRestore: phone.forget,
}))
vi.mock('@/domains/trip-data/services/file-copies', () => ({
  findMissingFiles: (_db: unknown, id: string) =>
    Promise.resolve(phone.missing[id] ?? []),
}))

async function open() {
  const page = mount(RestoredTrips, {
    props: { tripIds: ['first', 'second'] },
    global: {
      provide: { [DB_KEY as symbol]: {} },
      stubs: { RouterLink: RouterLinkStub },
    },
  })
  await flushPromises()
  return page
}

describe('The first screen after the phone brought the trips back', () => {
  beforeEach(() => {
    phone.wasRestored = true
    phone.missing = {}
    phone.forget.mockClear()
  })

  it('names each missing ticket of all trips and the way to get them', async () => {
    phone.missing = { first: ['flight.pdf'], second: ['hotel.pdf'] }
    const page = await open()
    expect(page.get('h2').text()).toBe('Your trips are back')
    expect(page.get('[role=alert]').text()).toContain('2 tickets are missing.')
    expect(page.findAll('li').map((line) => line.text())).toEqual([
      'flight.pdf',
      'hotel.pdf',
    ])
    expect(page.getComponent(RouterLinkStub).props('to')).toBe('/settings')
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
