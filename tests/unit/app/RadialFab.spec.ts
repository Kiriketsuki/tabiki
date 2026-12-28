import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { defineComponent, h, nextTick } from 'vue'
import RadialFab from '@/app/components/RadialFab.vue'

// jsdom polyfill for PointerEvent (inherits MouseEvent bubbling).
if (typeof globalThis.PointerEvent === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(globalThis as any).PointerEvent = class PointerEvent extends MouseEvent {
    constructor(type: string, init?: MouseEventInit) {
      super(type, init)
    }
  }
}

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/',
        name: 'home',
        component: defineComponent({ render: () => h('div') }),
      },
      {
        path: '/elsewhere',
        name: 'elsewhere',
        component: defineComponent({ render: () => h('div') }),
      },
    ],
  })
}

async function mountFab(props: Record<string, unknown> = {}) {
  const router = makeRouter()
  await router.push('/')
  await router.isReady()
  const wrapper = mount(RadialFab, {
    props,
    global: { plugins: [router] },
    attachTo: document.body,
  })
  return { wrapper, router }
}

describe('RadialFab (F10.2) — FAB never creates a trip on its own', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('Scenario: Tapping + opens the fan with New + Import slices and emits nothing yet', async () => {
    const { wrapper } = await mountFab()

    // Initially closed: fan container is rendered but the root is not in "--open"
    expect(wrapper.classes()).not.toContain('radial-fab--open')

    const button = wrapper.get('button.radial-fab__button')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(button.attributes('aria-label')).toBe('Add. New trip or import')

    await button.trigger('click')
    await nextTick()

    expect(wrapper.classes()).toContain('radial-fab--open')
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(button.attributes('aria-label')).toBe('Close menu')

    // Two labelled slices
    const slices = wrapper.findAll('button.radial-fab__slice')
    expect(slices).toHaveLength(2)
    expect(slices[0].attributes('aria-label')).toBe('Start a new trip')
    expect(slices[1].attributes('aria-label')).toBe('Import a trip')

    // Label text
    expect(wrapper.html()).toContain('New trip')
    expect(wrapper.html()).toContain('Import')

    // No trip creation emission by merely opening
    expect(wrapper.emitted('choose')).toBeUndefined()
  })

  it('Scenario: Tapping Close menu hides the two actions', async () => {
    const { wrapper } = await mountFab()
    const button = wrapper.get('button.radial-fab__button')
    await button.trigger('click')
    expect(wrapper.classes()).toContain('radial-fab--open')

    await button.trigger('click')
    await nextTick()

    expect(wrapper.classes()).not.toContain('radial-fab--open')
    expect(button.attributes('aria-expanded')).toBe('false')
  })

  it('Scenario: Pressing Escape closes the open fan', async () => {
    const { wrapper } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')
    expect(wrapper.classes()).toContain('radial-fab--open')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()

    expect(wrapper.classes()).not.toContain('radial-fab--open')
  })

  it('Scenario: Tapping outside the fan closes it', async () => {
    const { wrapper } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')
    expect(wrapper.classes()).toContain('radial-fab--open')

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await nextTick()

    expect(wrapper.classes()).not.toContain('radial-fab--open')
  })

  it('Scenario: Route change closes the fan (guards against stale radial)', async () => {
    const { wrapper, router } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')
    expect(wrapper.classes()).toContain('radial-fab--open')

    await router.push('/elsewhere')
    await nextTick()

    expect(wrapper.classes()).not.toContain('radial-fab--open')
  })

  it('Scenario: suppressClose prevents outside-tap + Escape from closing (modal-open guard)', async () => {
    const { wrapper } = await mountFab({ suppressClose: true })
    await wrapper.get('button.radial-fab__button').trigger('click')
    expect(wrapper.classes()).toContain('radial-fab--open')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await nextTick()

    expect(wrapper.classes()).toContain('radial-fab--open')
  })

  it('Scenario: Starting a new trip — left slice chooses "new" and closes the fan', async () => {
    const { wrapper } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')

    const leftSlice = wrapper.findAll('button.radial-fab__slice')[0]
    await leftSlice.trigger('click')

    expect(wrapper.emitted('choose')).toEqual([['new']])
    expect(wrapper.classes()).not.toContain('radial-fab--open')
  })

  it('Scenario: Tapping the import slice — right slice chooses "import" and closes the fan', async () => {
    const { wrapper } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')

    const rightSlice = wrapper.findAll('button.radial-fab__slice')[1]
    await rightSlice.trigger('click')

    expect(wrapper.emitted('choose')).toEqual([['import']])
    expect(wrapper.classes()).not.toContain('radial-fab--open')
  })

  it('moves between actions with arrows and returns to the trigger on Escape', async () => {
    const { wrapper } = await mountFab()
    const trigger = wrapper.get('button.radial-fab__button')
    const choices = wrapper.findAll('button.radial-fab__slice')
    await trigger.trigger('click')
    await trigger.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(choices[0].element)
    await choices[0].trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(choices[1].element)
    await choices[1].trigger('keydown', { key: 'Escape' })
    expect(document.activeElement).toBe(trigger.element)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('Keyboard: Enter on a focused slice triggers the corresponding selection', async () => {
    const { wrapper } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')

    const slices = wrapper.findAll('button.radial-fab__slice')
    await slices[0].trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('choose')).toEqual([['new']])
  })

  it('offers a stop and a booking first inside a trip', async () => {
    const { wrapper } = await mountFab({ inTrip: true })
    const trigger = wrapper.get('button.radial-fab__button')
    expect(trigger.attributes('aria-label')).toBe('Add to this trip')
    await trigger.trigger('click')
    const slices = wrapper.findAll('button.radial-fab__slice')
    expect(slices.map((slice) => slice.text())).toEqual([
      'Stop',
      'Booking',
      'New trip',
      'Import',
    ])

    // The arrows go through all four and stop at each end.
    await trigger.trigger('keydown', { key: 'ArrowLeft' })
    for (const slice of slices) {
      expect(document.activeElement).toBe(slice.element)
      await slice.trigger('keydown', { key: 'ArrowRight' })
    }
    expect(document.activeElement).toBe(slices[3].element)

    await slices[0].trigger('click')
    await slices[1].trigger('click')
    expect(wrapper.emitted('choose')).toEqual([['stop'], ['booking']])
    wrapper.unmount()
  })
})
