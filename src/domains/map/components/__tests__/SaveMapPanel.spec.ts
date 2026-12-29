import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import SaveMapPanel from '../SaveMapPanel.vue'
import { selectArea } from '@/domains/map/services/saved-area'

const area = {
  ...selectArea([]),
  tiles: Array.from({ length: 224 }, (_, i) => '9/' + i + '/0'),
  downloadBytes: 20_663_735,
  storageBytes: 33_697_308,
}
const props = { area, areaName: 'Lisbon and Porto' }
const saved = {
  persistent: true,
  savedAt: '2026-12-27T08:00:00.000Z',
  storageBytes: 33_697_308,
  downloadBytes: 20_663_735,
  tiles: area.tiles,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('shows the area, estimates, provider and limit before one save event', async () => {
  const panel = mount(SaveMapPanel, {
    props: { ...props, state: { kind: 'size' } },
  })
  for (const text of [
    'Lisbon and Porto',

    'About 21 MB',
    'About 34 MB',
    'It can need a little more space.',
    '50 MB',
    'OpenFreeMap sees',
  ])
    expect(panel.text()).toContain(text)
  expect(panel.text()).not.toMatch(/tiles|storage overhead/i)
  expect(panel.emitted('save')).toBeUndefined()
  expect(panel.get('button').text()).toBe('Save map')
  await panel.get('button').trigger('click')
  expect(panel.emitted('save')).toHaveLength(1)
})

it('offers cancellation while the phone checks sizes and saves tiles', async () => {
  const panel = mount(SaveMapPanel, {
    props: { ...props, state: { kind: 'progress', completed: 0 } },
  })
  expect(panel.text()).toContain('Checking the size, 0 of 224')
  await panel.setProps({
    state: { kind: 'progress', completed: 0, checked: 90 },
  })
  expect(panel.text()).toContain('Checking the size, 90 of 224')
  expect(panel.text()).not.toMatch(/%|MB downloaded/)
  expect(panel.get('progress').attributes('value')).toBe('90')
  await panel.setProps({
    state: { kind: 'progress', completed: 112, bytes: 10_000_000 },
  })
  expect(panel.get('progress').attributes('value')).toBe('112')
  expect(panel.get('progress').attributes('max')).toBe('224')
  expect(panel.text()).toContain('50%')
  expect(panel.text()).toContain('10 MB')
  expect(panel.text()).not.toMatch(/tiles|112|224/)
  expect(panel.get('button').text()).toBe('Cancel')
  await panel.get('button').trigger('click')
  expect(panel.emitted('cancel')).toHaveLength(1)
  await panel.setProps({ state: { kind: 'cancelled' } })
  expect(panel.text()).toContain('Save cancelled')
  expect(panel.get('button').text()).toBe('Save map')
  expect(panel.emitted('save')).toBeUndefined()
})

it.each([true, false])(
  'reports only the verified map, persistent=%s',
  (persistent) => {
    const panel = mount(SaveMapPanel, {
      props: {
        ...props,
        state: {
          kind: 'saved',
          map: { ...saved, persistent, storageBytes: 12_000_000 },
        },
      },
    })
    expect(panel.text()).toContain('Map saved')
    expect(panel.get('time').attributes('datetime')).toBe(saved.savedAt)
    expect(panel.text()).toContain('12 MB')
    expect(panel.text()).not.toContain('Ready for flight mode')
    if (persistent) expect(panel.text()).not.toMatch(/may remove|Home Screen/)
    else
      expect(panel.text().replace(/\s+/g, ' ')).toContain(
        'This phone may remove the map to free space. Add Tabiki to your Home Screen to keep it safer.',
      )
  },
)

it.each([true, false])(
  'warns in the phone app even for an old map, persistent=%s',
  (persistent) => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    const panel = mount(SaveMapPanel, {
      props: {
        ...props,
        state: { kind: 'saved', map: { ...saved, persistent } },
      },
    })
    expect(panel.text()).toContain(
      'This phone may remove the map to free space.',
    )
    expect(panel.text()).not.toContain('Home Screen')
  },
)

it('offers smaller coverage for an excessive count or measured size', async () => {
  const panel = mount(SaveMapPanel, {
    props: {
      ...props,
      state: { kind: 'size' },
      area: { ...area, stops: [{ lat: 38, lng: -9 }], tooLarge: true },
    },
  })
  expect(panel.text()).toContain('Area too large')
  await panel.setProps({
    state: { kind: 'too-large' },
    area: { ...area, stops: [{ lat: 38, lng: -9 }] },
  })
  expect(panel.text()).not.toMatch(/tiles|50 MB/)
  await panel.get('button').trigger('click')
  expect(panel.emitted('smaller')).toHaveLength(1)
  expect(panel.emitted('save')).toBeUndefined()
})

it('offers removal only when the phone holds a previous map', async () => {
  const panel = mount(SaveMapPanel, {
    props: { ...props, state: { kind: 'no-space' } },
  })
  expect(panel.text()).toContain('Free space')
  expect(panel.text()).not.toContain('Remove saved map')
  await panel.setProps({ state: { kind: 'no-space', previous: saved } })
  const remove = panel
    .findAll('button')
    .find((button) => button.text() === 'Remove saved map')!
  await remove.trigger('click')
  expect(panel.emitted('remove')).toHaveLength(1)
})

it('does not offer a save without any locations', () => {
  const panel = mount(SaveMapPanel, {
    props: { ...props, state: { kind: 'size' }, area: selectArea([]) },
  })
  expect(panel.find('button').exists()).toBe(false)
})

it('explains a lost signal and keeps the time of the previous map', async () => {
  const panel = mount(SaveMapPanel, {
    props: { ...props, state: { kind: 'lost', previous: saved } },
  })
  expect(panel.text()).toContain(
    'The signal is gone. Tabiki saved nothing. Try again.',
  )
  expect(panel.text()).toContain('is still on this phone')
  expect(panel.get('time').attributes('datetime')).toBe(saved.savedAt)
  await panel.get('button').trigger('click')
  expect(panel.emitted('save')).toHaveLength(1)
})

it('makes no further offer for an area that is still too large at lower detail', () => {
  const panel = mount(SaveMapPanel, {
    props: {
      ...props,
      area: { ...area, maxZoom: 13 },
      state: { kind: 'too-large' },
    },
  })
  expect(panel.text()).toContain('Area too large')
  expect(panel.find('button').exists()).toBe(false)
})
