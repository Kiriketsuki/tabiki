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
    expect(button.attributes('aria-label')).toBe('New trip or import')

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
    expect(wrapper.emitted('new')).toBeUndefined()
    expect(wrapper.emitted('import')).toBeUndefined()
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

  it('Scenario: Starting a new trip — left slice emits "new" and closes the fan', async () => {
    const { wrapper } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')

    const leftSlice = wrapper.findAll('button.radial-fab__slice')[0]
    await leftSlice.trigger('click')

    expect(wrapper.emitted('new')).toHaveLength(1)
    expect(wrapper.emitted('import')).toBeUndefined()
    expect(wrapper.classes()).not.toContain('radial-fab--open')
  })

  it('Scenario: Tapping the import slice — right slice emits "import" and closes the fan', async () => {
    const { wrapper } = await mountFab()
    await wrapper.get('button.radial-fab__button').trigger('click')

    const rightSlice = wrapper.findAll('button.radial-fab__slice')[1]
    await rightSlice.trigger('click')

    expect(wrapper.emitted('import')).toHaveLength(1)
    expect(wrapper.emitted('new')).toBeUndefined()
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
    expect(wrapper.emitted('new')).toHaveLength(1)
  })
})
