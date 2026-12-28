import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import DropTab from '@/domains/trip-data/components/DropTab.vue'

// jsdom has no drag and drop entries, so these stand in for the browser's.
function file(name: string, content = name, size?: number): FileSystemEntry {
  const value = new File([content], name)
  if (size !== undefined) Object.defineProperty(value, 'size', { value: size })
  return {
    name,
    isFile: true,
    isDirectory: false,
    file: (ok: (value: File) => void) => ok(value),
  } as unknown as FileSystemEntry
}

function folder(name: string, ...children: FileSystemEntry[]): FileSystemEntry {
  return {
    name,
    isFile: false,
    isDirectory: true,
    createReader: () => {
      const batches = [children, []]
      return {
        readEntries: (ok: (value: FileSystemEntry[]) => void) =>
          ok(batches.shift() ?? []),
      }
    },
  } as unknown as FileSystemEntry
}

async function drop(wrapper: ReturnType<typeof mount>, entry: FileSystemEntry) {
  const before = wrapper.emitted('data')?.length ?? 0
  await wrapper.trigger('drop', {
    dataTransfer: { items: [{ webkitGetAsEntry: () => entry }] },
  })
  await vi.waitFor(() =>
    expect(wrapper.emitted('data')?.length ?? 0).toBeGreaterThan(before),
  )
  await flushPromises()
  return wrapper.emitted('data')!.at(-1)![0] as Map<string, string> | null
}

const TWO_COPIES = folder('trip', file('day-1.trkip'), file('day-1.trkip.md'))

describe('folder drop', () => {
  it('keeps both root names until it can warn about duplicate paths', async () => {
    const wrapper = mount(DropTab)
    const items = ['first', 'second'].map((name) => ({
      webkitGetAsEntry: () => folder(name, file('trip.trkip', name)),
    }))
    await wrapper.trigger('drop', { dataTransfer: { items } })
    await vi.waitFor(() => {
      expect(wrapper.get('[role="alert"]').text()).toContain(
        'Two files have the name "trip.trkip". Keep one of them.',
      )
    })
    expect(wrapper.emitted('data')).toEqual([[null]])
  })

  it('checks a whole folder first and allows a smaller retry', async () => {
    const wrapper = mount(DropTab)
    const trip = file('trip.trkip', 'plan', 20_000_000)
    const photo = file('photo.jpg', 'picture', 40_000_000)
    const day = folder('nested', file('day.trkip.md', 'x'))
    const reader = vi.spyOn(FileReader.prototype, 'readAsText')
    try {
      expect(await drop(wrapper, folder('trip', trip, photo, day))).toBeNull()
      expect(reader).not.toHaveBeenCalled()
      expect(wrapper.get('[role="alert"]').text()).toBe(
        'This trip is too large for Tabiki. Its trip files have more than 20 MB.',
      )
    } finally {
      reader.mockRestore()
    }
    const retry = await drop(wrapper, folder('trip', trip, photo))
    expect(retry).toEqual(new Map([['trip.trkip', 'plan']]))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('reads folders inside folders and skips the macOS files', async () => {
    const data = await drop(
      mount(DropTab),
      folder(
        'portugal',
        file('trip.trkip'),
        file('._trip.trkip'),
        folder('days', file('day-1.trkip.md')),
        folder('__MACOSX', file('day-2.trkip')),
      ),
    )

    expect([...data!.keys()].sort()).toEqual(['days/day-1.trkip', 'trip.trkip'])
  })

  it('shows the error box for two copies of one file', async () => {
    const wrapper = mount(DropTab)

    const data = await drop(wrapper, TWO_COPIES)

    expect(data).toBeNull()
    const alert = wrapper.get('[role="alert"]').text()
    expect(alert).toContain('day-1.trkip')
    expect(alert).toContain('drop the folder again')
    expect(wrapper.text()).not.toContain('Dropped')
  })

  it('removes the message after a good drop', async () => {
    const wrapper = mount(DropTab)
    await drop(wrapper, TWO_COPIES)

    await drop(wrapper, folder('trip', file('trip.trkip')))

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
