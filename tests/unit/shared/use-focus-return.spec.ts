import { afterEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useFocusReturn } from '@/shared/ui/use-focus-return'

const Leaf = defineComponent({
  setup() {
    useFocusReturn()
    return () => h('div', { role: 'dialog' }, [h('button', 'In the window')])
  },
})
const nextTask = () => new Promise((resolve) => setTimeout(resolve))

enableAutoUnmount(afterEach)
afterEach(() => document.body.replaceChildren())

function openFrom(opener: HTMLElement) {
  document.body.append(opener)
  opener.focus()
  const leaf = mount(Leaf, { attachTo: document.body })
  leaf.get('button').element.focus()
  return leaf
}

describe('useFocusReturn', () => {
  it('gives the focus back to the button that opened the window', async () => {
    const opener = document.createElement('button')
    const leaf = openFrom(opener)
    expect(document.activeElement).not.toBe(opener)

    leaf.unmount()
    await nextTask()
    expect(document.activeElement).toBe(opener)
  })

  it('leaves the focus alone when the button is gone', async () => {
    const opener = document.createElement('button')
    const next = document.createElement('button')
    const leaf = openFrom(opener)
    opener.remove()
    document.body.append(next)
    next.focus()

    leaf.unmount()
    await nextTask()
    expect(document.activeElement).toBe(next)
  })

  it('remembers the button on the page when one window leads to the next', async () => {
    const opener = document.createElement('button')
    const first = openFrom(opener)
    const second = mount(Leaf, { attachTo: document.body })
    first.unmount()
    await nextTask()
    expect(document.activeElement).not.toBe(opener)

    second.unmount()
    await nextTask()
    expect(document.activeElement).toBe(opener)
  })

  it('returns to a field in the window below', async () => {
    const form = document.createElement('div')
    form.setAttribute('role', 'dialog')
    const name = form.appendChild(document.createElement('input'))
    document.body.append(form)
    name.focus()
    const warning = mount(Leaf, { attachTo: document.body })
    warning.get('button').element.focus()

    warning.unmount()
    await nextTask()
    expect(document.activeElement).toBe(name)
  })
})
