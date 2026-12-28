import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import DropTab from '@/domains/trip-data/components/DropTab.vue'

// jsdom has no drag and drop entries, so these stand in for the browser's.
function file(name: string, content = name): FileSystemEntry {
  return {
    name,
    isFile: true,
    isDirectory: false,
    file: (ok: (value: File) => void) => ok(new File([content], name)),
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

function chosen(webkitRelativePath: string, text = vi.fn(async () => 'trip')) {
  return { webkitRelativePath, text }
}

describe('a folder from the file picker', () => {
  it('keeps folders inside the chosen folder and reads only trip files', async () => {
    const wrapper = mount(DropTab)
    const input = wrapper.get('input[type="file"][webkitdirectory]')
    const skip = vi.fn(async () => 'other')
    Object.defineProperty(input.element, 'files', {
      value: [
        chosen('sample/trip.trkip'),
        chosen('sample/days/day-1.trkip.md'),
        chosen('sample/photo.jpg', skip),
        chosen('sample/__MACOSX/trip.trkip', skip),
      ],
    })
    await input.trigger('change')
    await flushPromises()
    expect(skip).not.toHaveBeenCalled()
    expect(wrapper.emitted('data')?.at(-1)?.[0]).toEqual(
      new Map([
        ['trip.trkip', 'trip'],
        ['days/day-1.trkip', 'trip'],
      ]),
    )
  })

  it('keeps the last choice when the first folder takes longer', async () => {
    const wrapper = mount(DropTab)
    const input = wrapper.get('input[type="file"][webkitdirectory]')
    let finish!: (text: string) => void
    const pending = new Promise<string>((resolve) => {
      finish = resolve
    })
    const files = [
      chosen(
        'first/trip.trkip',
        vi.fn(() => pending),
      ),
    ]
    Object.defineProperty(input.element, 'files', { value: files })
    await input.trigger('change')
    files[0] = chosen('last/trip.trkip')
    await input.trigger('change')
    await flushPromises()
    finish('first')
    await flushPromises()
    expect(wrapper.emitted('data')?.at(-1)?.[0]).toEqual(
      new Map([['trip.trkip', 'trip']]),
    )
  })
})

describe('folder drop', () => {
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
