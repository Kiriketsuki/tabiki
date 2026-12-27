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

async function mountFlow({
  exists = false,
  executeBatch = vi.fn(),
  existsBySlug = (): Promise<boolean> => Promise.resolve(exists),
} = {}) {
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
        [EXISTS_BY_SLUG_KEY as symbol]: existsBySlug,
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
  const changeDay2 = (from: string, to: string): Map<string, string> => {
    const files = sample()
    return files.set('day-2.trkip', files.get('day-2.trkip')!.replace(from, to))
  }

  it.each<[string, Map<string, string>, string, boolean]>([
    [
      'two stops with one id',
      sameStopTwice(),
      'Two stops have the same id: Arrive in Lisbon on EX101 (2027-05-10)',
      false,
    ],
    [
      'a day of another trip',
      changeDay2('trip: portugal-sample', 'trip: other-trip'),
      'The day 2027-05-11 belongs to another trip.',
      false,
    ],
    [
      'two days with one date in a trip that is here already',
      changeDay2("date: '2027-05-11'", "date: '2027-05-10'"),
      'Two days have the date 2027-05-10.',
      true,
    ],
  ])(
    'shows %s before the import, and nobody can start it',
    async (_name, files, reason, exists) => {
      const executeBatch = vi.fn()
      const { wrapper, press, submit } = await mountFlow({
        exists,
        executeBatch,
      })
      await submit(files)

      expect(wrapper.text()).toContain('1 thing to correct')
      expect(wrapper.text()).toContain(reason)
      expect(wrapper.text().split(reason)).toHaveLength(2)
      expect(wrapper.text()).not.toContain('Everything is fine')
      const button = wrapper
        .findAll('button')
        .find((candidate) => candidate.text() === 'Import')!
      expect(button.attributes('disabled')).toBeDefined()
      await press('Import')
      expect(executeBatch).not.toHaveBeenCalled()
      expect(wrapper.findComponent(MergeView).exists()).toBe(false)
    },
  )

  it('drops a late answer for files that the person replaced', async () => {
    const answers: ((exists: boolean) => void)[] = []
    const { wrapper, press, submit } = await mountFlow({
      existsBySlug: () => new Promise((resolve) => answers.push(resolve)),
    })
    await submit(changeDay2("date: '2027-05-11'", "date: '2027-05-10'"))
    await press('Back')
    await submit(sample())
    answers.forEach((answer) => answer(true))
    await flushPromises()

    expect(answers).toHaveLength(2)
    expect(wrapper.text()).toContain('Everything is fine')
  })

  it('lets a new trip have two days with one date', async () => {
    const { wrapper, router, press, submit } = await mountFlow()
    await submit(changeDay2("date: '2027-05-11'", "date: '2027-05-10'"))
    expect(wrapper.text()).toContain('1 thing to check')

    await press('Import')

    expect(router.currentRoute.value.params.slug).toBe('portugal-sample')
  })

  it('imports a corrected trip without a page reload', async () => {
    const executeBatch = vi.fn()
    const { wrapper, router, press, submit } = await mountFlow({ executeBatch })
    await submit(sameStopTwice())
    await press('Back')

    await submit(sample())
    expect(wrapper.text()).toContain('Everything is fine')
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
