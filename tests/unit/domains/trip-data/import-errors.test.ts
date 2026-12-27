import { describe, it, expect } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ImportFlow from '@/domains/trip-data/components/ImportFlow.vue'
import InputStep from '@/domains/trip-data/components/InputStep.vue'

const BROKEN = '---\ntype: trip\nname: a: b\n---\n'

async function mountFlow() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })
  const wrapper = mount(ImportFlow, {
    global: { plugins: [createPinia(), router] },
  })
  await flushPromises()
  return wrapper
}

async function submit(
  wrapper: Awaited<ReturnType<typeof mountFlow>>,
  files: Map<string, string>,
) {
  wrapper.findComponent(InputStep).vm.$emit('submit', files)
  await flushPromises()
}

describe('import page errors', () => {
  it('shows the file and the line on the input step', async () => {
    const wrapper = await mountFlow()
    await submit(wrapper, new Map([['trip.trkip', BROKEN]]))

    const alert = wrapper.get('[role="alert"]').text()
    expect(alert).toContain('trip.trkip, line 3')
    expect(alert).toContain('Tabiki cannot read line 3 of this file.')
    expect(alert).not.toContain('YAML')
    expect(alert).toContain('add your trip again')
    expect(alert).not.toContain('The file with the trip is missing')
  })

  it('names pasted text in plain words', async () => {
    const wrapper = await mountFlow()
    await submit(wrapper, new Map([['input.trkip', BROKEN]]))

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Pasted text, line 3',
    )
  })

  it('removes the message when the input changes', async () => {
    const wrapper = await mountFlow()
    await submit(wrapper, new Map([['trip.trkip', BROKEN]]))
    wrapper.findComponent(InputStep).vm.$emit('change')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
