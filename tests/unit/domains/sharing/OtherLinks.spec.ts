import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OtherLinks from '@/domains/sharing/components/OtherLinks.vue'
import type { PublishResult } from '@/domains/sharing/services/publish-service'

const others = [
  { tripName: 'Portugal Sample', link: { linkSecret: 'a' } as never },
  { tripName: 'Japan', link: { linkSecret: 'b' } as never },
]

function open(answer: () => Promise<PublishResult>, isSure = true) {
  vi.stubGlobal('confirm', () => isSure)
  const endOtherLink = vi.fn(answer)
  const sharing = { publisher: { endOtherLink } } as never
  const view = mount(OtherLinks, { props: { others, sharing } })
  const tap = async () => {
    await view.get('button').trigger('click')
    await flushPromises()
  }
  return { view, tap, endOtherLink }
}

describe('the links of a backup that did not come back', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('end with one tap and a yes', async () => {
    const { view, tap, endOtherLink } = open(() =>
      Promise.resolve({ kind: 'stopped' }),
    )
    expect(view.text()).toContain('Portugal Sample')
    await tap()
    expect(endOtherLink.mock.calls).toEqual(others.map(({ link }) => [link]))
    expect(view.text()).toContain('Nobody can open the links of the backup now')
    expect(view.find('button').exists()).toBe(false)
  })

  it('stay when the planner says no', async () => {
    const { tap, endOtherLink } = open(
      () => Promise.resolve({ kind: 'stopped' }),
      false,
    )
    await tap()
    expect(endOtherLink).not.toHaveBeenCalled()
  })

  it.each<[PublishResult, string]>([
    [{ kind: 'sign-in-needed' }, 'sign in'],
    [{ kind: 'other-planner', email: 'a@b.test' }, 'Sign in as a@b.test'],
    [{ kind: 'waiting', reason: 'offline' }, 'when the phone has a signal'],
  ])('say what still stops the work: %o', async (result, text) => {
    const { view, tap } = open(() => Promise.resolve(result))
    await tap()
    expect(view.text()).toContain('Not stopped yet.')
    expect(view.text()).toContain(text)
  })

  it('can try again after a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { view, tap } = open(() => Promise.reject(new Error('damaged')))
    await tap()
    expect(view.text()).toContain('could not stop the links. Try again.')
    expect(view.find('button').exists()).toBe(true)
  })

  it('have no button in a build with no server', () => {
    const view = mount(OtherLinks, { props: { others, sharing: null } })
    expect(view.find('button').exists()).toBe(false)
  })
})
