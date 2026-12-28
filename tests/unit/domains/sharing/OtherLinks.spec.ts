import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OtherLinks from '@/domains/sharing/components/OtherLinks.vue'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import type { PublishResult } from '@/domains/sharing/services/publish-service'
import { pressWhenReady } from '@test/helpers/ready-button'

const row = (id: string, tripName: string, isStopping = false) => ({
  ...{ id, tripName, isStopping },
})

async function open(
  answer: () => Promise<PublishResult> = () =>
    Promise.resolve({ kind: 'stopped' }),
  isSure = true,
) {
  let rows = [row('a', 'Portugal Sample'), row('b', 'Japan')]
  vi.spyOn(ShareRepository.prototype, 'findOtherLinks').mockImplementation(() =>
    Promise.resolve(rows),
  )
  const question = vi.fn((_text: string) => {})
  const endOtherLink = vi.fn(answer)
  const leaveOtherLink = vi.fn(() => Promise.resolve())
  const sharing = {
    publisher: { endOtherLink, leaveOtherLink, onResult: () => () => {} },
    windows: { listen: () => () => {} },
  } as never
  const show = async () => {
    const view = mount(OtherLinks, {
      props: { db: {} as never, sharing, restores: 0 },
    })
    await flushPromises()
    return view
  }
  const view = await show()
  const tap = async (index = 0) => {
    await view.findAll('button')[index].trigger('click')
    await flushPromises()
    const asked = view.find('.safe-question')
    if (!asked.exists()) return
    question(asked.text())
    await pressWhenReady(() => asked.findAll('button')[isSure ? 1 : 0])
    await flushPromises()
  }
  const save = (next: typeof rows) => (rows = next)
  return { view, show, tap, save, question, endOtherLink, leaveOtherLink }
}

describe('the links of a backup that found no place', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('stand there again when the planner comes back to Settings', async () => {
    const { view, show } = await open()
    view.unmount()
    const again = await show()
    expect(again.text()).toContain('Portugal Sample')
    expect(again.text()).toContain('Japan')
  })

  it('end with one tap and a yes', async () => {
    const { view, tap, save, question, endOtherLink } = await open()
    save([])
    await tap()
    expect(question.mock.calls[0][0]).toContain('Portugal Sample, Japan')
    expect(question.mock.calls[0][0]).toContain('An old phone')
    expect(endOtherLink.mock.calls).toEqual([['a'], ['b']])
    expect(view.text()).toBe('Nobody can open these links now.')
  })

  it('say when another window changed the list', async () => {
    const { view, tap, save } = await open(() =>
      Promise.resolve({ kind: 'replaced' }),
    )
    save([])
    await tap()
    expect(view.text()).toContain('Another window changed this list')
  })

  it('can stay open, and then go from the list', async () => {
    const { view, tap, save, endOtherLink, leaveOtherLink } = await open()
    save([])
    await tap(1)
    expect(leaveOtherLink.mock.calls).toEqual([['a'], ['b']])
    expect(endOtherLink).not.toHaveBeenCalled()
    expect(view.text()).toBe('')
  })

  it('stay as they are when the planner says no', async () => {
    const { view, tap, endOtherLink, leaveOtherLink } = await open(
      undefined,
      false,
    )
    await tap(0)
    await tap(1)
    expect(endOtherLink).not.toHaveBeenCalled()
    expect(leaveOtherLink).not.toHaveBeenCalled()
    expect(view.findAll('button')).toHaveLength(2)
  })

  it.each<[PublishResult, string]>([
    [{ kind: 'sign-in-needed' }, 'sign in'],
    [{ kind: 'other-planner', email: 'a@b.test' }, 'belongs to a@b.test'],
    [{ kind: 'waiting', reason: 'offline' }, 'when the phone has a signal'],
  ])('say what still stops the work: %o', async (result, text) => {
    const { view, tap } = await open(() => Promise.resolve(result))
    await tap()
    expect(view.text()).toContain('Not stopped yet.')
    expect(view.text()).toContain(text)
  })

  it('show a stop that still waits, also after a new visit', async () => {
    const { show, save } = await open()
    save([row('a', 'Portugal Sample', true)])
    const view = await show()
    expect(view.text()).toContain('still stops the link of a backup for')
    expect(view.find('button').exists()).toBe(false)
  })

  it('can try again after a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { view, tap } = await open(() => Promise.reject(new Error('damaged')))
    await tap()
    expect(view.text()).toContain('could not change the links. Try again.')
    expect(view.findAll('button')).toHaveLength(2)
  })
})
