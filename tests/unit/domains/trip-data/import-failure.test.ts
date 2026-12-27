import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ImportFlow from '@/domains/trip-data/components/ImportFlow.vue'
import InputStep from '@/domains/trip-data/components/InputStep.vue'
import MergeView from '@/domains/trip-data/components/MergeView.vue'
import {
  DB_KEY,
  FIND_EXISTING_TRIP_KEY,
  EXISTS_BY_SLUG_KEY,
} from '@/domains/trip-data/injection-keys'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { makeMockAdapter } from '@test/helpers/makeMockAdapter'

const SAMPLE_DIR = resolve('tests/fixtures/portugal-sample')

function sample(): Map<string, string> {
  return new Map(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      readFileSync(resolve(SAMPLE_DIR, name), 'utf-8'),
    ]),
  )
}

function sameStopTwice(): Map<string, string> {
  const files = sample()
  const second = files
    .get('day-2.trkip')!
    .replace('id: monastery', 'id: arrive-lisbon')
  return files.set('day-2.trkip', second)
}

const EXISTING = {
  trip: { id: 'portugal-sample', slug: 'portugal-sample', created_at: '' },
  days: [],
  items: [],
  destinations: [],
  tags: [],
} as unknown as FullTrip

async function mountFlow({ exists = false, executeBatch = vi.fn() } = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      {
        path: '/trips/:slug',
        name: 'trip-detail',
        component: { template: '<div />' },
      },
    ],
  })
  const wrapper = mount(ImportFlow, {
    global: {
      plugins: [createPinia(), router],
      provide: {
        [DB_KEY as symbol]: makeMockAdapter({ executeBatch }),
        [FIND_EXISTING_TRIP_KEY as symbol]: () => Promise.resolve(EXISTING),
        [EXISTS_BY_SLUG_KEY as symbol]: () => Promise.resolve(exists),
      },
    },
  })
  await flushPromises()

  const press = async (label: string) => {
    await wrapper
      .findAll('button')
      .find((button) => button.text() === label)!
      .trigger('click')
    await flushPromises()
  }
  const submit = async (files: Map<string, string>) => {
    wrapper.findComponent(InputStep).vm.$emit('submit', files)
    await flushPromises()
  }
  const applyMerge = async () => {
    wrapper.findComponent(MergeView).vm.$emit('apply', new Map())
    await flushPromises()
  }
  const alert = () => wrapper.find('[role="alert"]')
  return { wrapper, router, press, submit, applyMerge, alert }
}

describe('a failed import', () => {
  it('shows the reason on the check step and keeps Import off', async () => {
    const executeBatch = vi.fn()
    const { wrapper, submit } = await mountFlow({ executeBatch })
    await submit(sameStopTwice())

    expect(wrapper.text()).toContain(
      'Two stops have the same id: Arrive in Lisbon on EX101 (2027-05-10)',
    )
    expect(wrapper.text()).not.toContain('Everything is fine')
    const button = wrapper
      .findAll('button')
      .find((candidate) => candidate.text() === 'Import')!
    expect(button.attributes('disabled')).toBeDefined()
    expect(executeBatch).not.toHaveBeenCalled()
  })

  it('imports a corrected trip without a page reload', async () => {
    const executeBatch = vi.fn()
    const { router, press, submit, alert } = await mountFlow({ executeBatch })
    await submit(sameStopTwice())
    await press('Back')
    expect(alert().exists()).toBe(false)

    await submit(sample())
    await press('Import')

    expect(executeBatch).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.params.slug).toBe('portugal-sample')
  })

  it('tries again after the database refuses the write', async () => {
    const executeBatch = vi.fn().mockRejectedValueOnce(new Error('disk full'))
    const { router, press, submit, alert } = await mountFlow({ executeBatch })
    await submit(sample())
    await press('Import')
    expect(alert().text()).toContain('Tabiki could not import the trip.')
    expect(alert().text()).not.toContain('disk full')

    await press('Import')

    expect(router.currentRoute.value.params.slug).toBe('portugal-sample')
  })

  it('imports again after Back from the merge step', async () => {
    const { wrapper, press, submit } = await mountFlow({ exists: true })
    await submit(sample())
    await press('Import')
    await press('Back')
    await press('Import')

    expect(wrapper.findComponent(MergeView).exists()).toBe(true)
  })

  it('shows why a merge failed and applies it on a second try', async () => {
    const executeBatch = vi.fn().mockRejectedValueOnce(new Error('disk full'))
    const { router, press, submit, applyMerge, alert } = await mountFlow({
      exists: true,
      executeBatch,
    })
    await submit(sample())
    await press('Import')
    await applyMerge()
    expect(alert().text()).toContain('Tabiki could not save the trip.')
    expect(alert().text()).not.toContain('disk full')

    await applyMerge()

    expect(router.currentRoute.value.params.slug).toBe('portugal-sample')
  })
})
