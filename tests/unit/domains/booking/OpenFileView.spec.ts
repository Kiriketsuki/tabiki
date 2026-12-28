import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { BookingService } from '@/domains/booking/services/BookingService'
import OpenFileView from '@/domains/booking/views/OpenFileView.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  addWaitingFile,
  idOfFile,
  removeWaitingFile,
  savingFile,
  setSavingFile,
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

const newRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component },
      { path: '/open-file', name: 'open-file', component },
      { path: '/trips/:slug/:bookingId', name: 'booking-detail', component },
    ],
  })

async function open(router = newRouter()) {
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
    setSavingFile(undefined)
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
    const id = idOfFile(waitingFiles.value[0])
    await Promise.all([button.trigger('click'), button.trigger('click')])
    await flushPromises()
    expect(add).toHaveBeenCalledOnce()
    expect(add.mock.calls[0]?.[0]).toMatchObject({
      id,
      bookingId: 'train',
      kind: 'document',
    })
    expect(router.currentRoute.value.path).toBe('/trips/portugal/train')
    expect(waitingFiles.value).toEqual([])
  })

  it('does not call a saved file unsaved when its booking does not open', async () => {
    vi.spyOn(BookingService.prototype, 'addAttachment').mockResolvedValue(
      {} as never,
    )
    const { page, router } = await open()
    vi.spyOn(router, 'replace').mockRejectedValue(new Error('gone'))
    await page.get('button').trigger('click')
    await flushPromises()
    expect(page.find('[role=alert]').exists()).toBe(false)
    expect(page.get('h1').text()).toBe('Your booking has the file')
    expect(waitingFiles.value).toEqual([])
    expect(savingFile.value).toBeUndefined()
  })

  it('has no note about a saved file while its booking opens', async () => {
    vi.spyOn(BookingService.prototype, 'addAttachment').mockResolvedValue(
      {} as never,
    )
    const { page, router } = await open()
    vi.spyOn(router, 'replace').mockReturnValue(new Promise(() => undefined))
    expect(localStorage).toHaveLength(1)
    await page.get('button').trigger('click')
    await flushPromises()
    expect(router.replace).toHaveBeenCalledOnce()
    expect(localStorage).toHaveLength(0)
  })

  it.each([
    ['the save ends', true, '/trips/portugal/train', ['hotel.pdf']],
    ['the save fails', false, '/open-file', ['ticket.pdf', 'hotel.pdf']],
  ])(
    'names the first of two files to a person who comes back when %s',
    async (_when, isGood, path, left) => {
      let end = () => undefined as void
      vi.spyOn(BookingService.prototype, 'addAttachment').mockImplementation(
        () =>
          new Promise((resolve, reject) => {
            end = () =>
              isGood ? resolve({} as never) : reject(new Error('fault'))
          }),
      )
      addWaitingFile(new File(['pdf'], 'hotel.pdf'))
      const { page, router } = await open()
      await page.get('button').trigger('click')
      await router.push('/')
      page.unmount()
      const again = await open(router)
      expect(again.page.text()).toContain('ticket.pdf')
      expect(again.page.get('button').attributes('disabled')).toBeDefined()
      end()
      await flushPromises()
      expect(router.currentRoute.value.path).toBe(path)
      expect(waitingFiles.value.map(({ name }) => name)).toEqual(left)
      const fault = again.page.find('[role=alert]')
      expect(fault.exists()).toBe(!isGood)
    },
  )

  it.each([
    ['fails', () => Promise.reject(new Error('gone'))],
    ['stops', () => Promise.resolve({ type: 4 })],
  ])(
    'tells a person who came back that the file is saved when its booking %s to open',
    async (_how, replace) => {
      let end = () => undefined as void
      vi.spyOn(BookingService.prototype, 'addAttachment').mockImplementation(
        () => new Promise((resolve) => (end = () => resolve({} as never))),
      )
      const { page, router } = await open()
      await page.get('button').trigger('click')
      await router.push('/')
      page.unmount()
      const again = await open(router)
      vi.spyOn(router, 'replace').mockImplementation(replace as never)
      end()
      await flushPromises()
      expect(router.replace).toHaveBeenCalledOnce()
      expect(again.page.get('h1').text()).toBe('Your booking has the file')
      expect(again.page.text()).not.toContain('open the file with Tabiki again')
      expect(waitingFiles.value).toEqual([])
    },
  )

  it('tells it also to a person who comes back after the save', async () => {
    let end = () => undefined as void
    vi.spyOn(BookingService.prototype, 'addAttachment').mockImplementation(
      () => new Promise((resolve) => (end = () => resolve({} as never))),
    )
    const { page, router } = await open()
    await page.get('button').trigger('click')
    await router.push('/')
    page.unmount()
    end()
    await flushPromises()
    const again = await open(router)
    expect(again.page.get('h1').text()).toBe('Your booking has the file')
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
