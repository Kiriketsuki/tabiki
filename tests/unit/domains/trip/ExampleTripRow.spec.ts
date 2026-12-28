import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import ExampleTripRow from '@/domains/trip/components/ExampleTripRow.vue'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

it('says that the example stays when the database does not answer', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const read = vi
    .spyOn(TripRepository.prototype, 'findById')
    .mockRejectedValue(new Error('disk I/O error'))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<p />' } }],
  })
  const row = mount(ExampleTripRow, {
    props: { db: {} as ISqliteAdapter },
    global: { plugins: [router] },
  })
  await row.get('button').trigger('click')
  await flushPromises()
  expect(read).toHaveBeenCalledOnce()
  expect(row.get('[role="alert"]').text()).toBe(
    'Tabiki could not remove this trip. Try again.',
  )
  expect(row.get('button').attributes('disabled')).toBeUndefined()
})
