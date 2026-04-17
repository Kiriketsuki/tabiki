import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref, defineComponent, nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { useDismissibleOverlay } from '../use-dismissible-overlay'

/* jsdom does not implement PointerEvent — polyfill with MouseEvent */
if (typeof globalThis.PointerEvent === 'undefined') {
  ;(globalThis as Record<string, unknown>).PointerEvent = class PointerEvent extends MouseEvent {
    constructor(type: string, params?: PointerEventInit) {
      super(type, params)
    }
  }
}

function mountHarness(options?: {
  dismissOn?: readonly ('esc' | 'clickOutside')[]
}) {
  const isOpen = ref(false)
  const onClose = vi.fn()
  let api!: ReturnType<typeof useDismissibleOverlay>

  const wrapper = mount(
    defineComponent({
      setup() {
        const rootRef = ref<HTMLElement | null>(null)
        api = useDismissibleOverlay({
          isOpen,
          onClose,
          rootRef,
          ...(options?.dismissOn ? { dismissOn: options.dismissOn } : {}),
        })
        return { rootRef }
      },
      template:
        '<div ref="rootRef" data-testid="overlay-root"><slot /></div>',
    }),
  )

  return { wrapper, isOpen, onClose, api }
}

function pressEscape(): void {
  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape' }),
  )
}

function clickOutside(): void {
  document.body.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true }),
  )
}

describe('use-dismissible-overlay', () => {
  let wrapper: VueWrapper
  let isOpen: ReturnType<typeof mountHarness>['isOpen']
  let onClose: ReturnType<typeof mountHarness>['onClose']
  let api: ReturnType<typeof mountHarness>['api']

  beforeEach(() => {
    ;({ wrapper, isOpen, onClose, api } = mountHarness())
  })

  afterEach(() => {
    wrapper.unmount()
  })

  it('does NOT call onClose when Esc is pressed while closed', () => {
    pressEscape()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('calls onClose when Esc is pressed while open', async () => {
    isOpen.value = true
    await nextTick()

    pressEscape()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('calls onClose when clicking outside the root while open', async () => {
    isOpen.value = true
    await nextTick()

    clickOutside()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('does NOT call onClose when clicking inside the root while open', async () => {
    isOpen.value = true
    await nextTick()

    const root = wrapper.find('[data-testid="overlay-root"]').element
    root.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true }),
    )

    expect(onClose).not.toHaveBeenCalled()
  })

  it('removes listeners when isOpen becomes false', async () => {
    isOpen.value = true
    await nextTick()

    isOpen.value = false
    await nextTick()

    pressEscape()
    clickOutside()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('close() calls onClose', () => {
    api.close()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('respects dismissOn: only esc', async () => {
    ;({ wrapper, isOpen, onClose, api } = mountHarness({
      dismissOn: ['esc'],
    }))

    isOpen.value = true
    await nextTick()

    clickOutside()
    expect(onClose).not.toHaveBeenCalled()

    pressEscape()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('respects dismissOn: only clickOutside', async () => {
    ;({ wrapper, isOpen, onClose, api } = mountHarness({
      dismissOn: ['clickOutside'],
    }))

    isOpen.value = true
    await nextTick()

    pressEscape()
    expect(onClose).not.toHaveBeenCalled()

    clickOutside()
    expect(onClose).toHaveBeenCalledOnce()
  })
})
