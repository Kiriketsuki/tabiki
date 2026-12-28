import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { BookingService } from '@/domains/booking/services/BookingService'
import OpenFileView from '@/domains/booking/views/OpenFileView.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  addWaitingFile,
  removeWaitingFile,
  waitingFiles,
} from '@/shared/incoming-file'

const component = { template: '<p />' }
const row = {
  id: 'train',
  name: 'Train to Porto',
  type: 'generic',
  date_start: '2027-06-01',
  trip_id: 'portugal',
  trip_name: 'Portugal',
  trip_end: '2999-01-01',
}

async function open() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component },
      { path: '/open-file', name: 'open-file', component },
      { path: '/trips/:slug/:bookingId', name: 'booking-detail', component },
    ],
  })
  await router.push('/open-file')
  const page = mount(OpenFileView, {
    global: {
      plugins: [router],
      provide: {
        [DB_KEY as symbol]: { execute: () => Promise.resolve([row]) },
      },
    },
  })
  await flushPromises()
  return { page, router }
}

describe('A file from another app', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    addWaitingFile(new File(['pdf'], 'ticket.pdf', { type: 'application/pdf' }))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    waitingFiles.value.forEach(removeWaitingFile)
  })

  it('goes into the booking that the person taps, and only once', async () => {
    const add = vi
      .spyOn(BookingService.prototype, 'addAttachment')
      .mockResolvedValue({} as never)
    const { page, router } = await open()
    expect(page.text()).toContain('ticket.pdf')
    const button = page.get('button')
    expect(button.text()).toContain('1 Jun')
    await Promise.all([button.trigger('click'), button.trigger('click')])
    await flushPromises()
    expect(add).toHaveBeenCalledOnce()
    expect(add.mock.calls[0]?.[0]).toMatchObject({
      bookingId: 'train',
      kind: 'document',
    })
    expect(router.currentRoute.value.path).toBe('/trips/portugal/train')
    expect(waitingFiles.value).toEqual([])
  })

  it('stays on the page with the file when the phone is full', async () => {
    vi.spyOn(BookingService.prototype, 'addAttachment').mockRejectedValue(
      new Error('database or disk is full'),
    )
    const { page, router } = await open()
    await page.get('button').trigger('click')
    await flushPromises()
    expect(page.get('[role=alert]').text()).toContain('This phone is full')
    expect(router.currentRoute.value.path).toBe('/open-file')
    expect(waitingFiles.value).toHaveLength(1)
  })

  it('leaves a person alone who went away during the save', async () => {
    let finish = () => undefined as void
    const add = vi
      .spyOn(BookingService.prototype, 'addAttachment')
      .mockImplementation(
        () => new Promise((resolve) => (finish = () => resolve({} as never))),
      )
    const { page, router } = await open()
    await page.get('button').trigger('click')
    await router.push('/')
    page.unmount()
    // The person comes back to the question before the save ends.
    const again = await open()
    await again.page.get('button').trigger('click')
    expect(add).toHaveBeenCalledOnce()
    finish()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
    expect(waitingFiles.value).toEqual([])
  })

  it('keeps the file when the person goes to another page', async () => {
    const { page } = await open()
    page.unmount()
    expect(waitingFiles.value).toHaveLength(1)
  })

  it('drops the file only when the person says so', async () => {
    const { page, router } = await open()
    const [no] = page
      .findAll('button')
      .filter((button) => button.text() === 'Do not keep this file')
    await no?.trigger('click')
    await flushPromises()
    expect(waitingFiles.value).toEqual([])
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('says so when the file did not arrive', async () => {
    waitingFiles.value.forEach(removeWaitingFile)
    const { page } = await open()
    expect(page.get('h1').text()).toBe('The file did not arrive')
    expect(page.findAll('button').map((button) => button.text())).toEqual([
      'Open your trips',
    ])
  })
})
