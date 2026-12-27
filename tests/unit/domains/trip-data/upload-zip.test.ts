import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { strToU8, zipSync } from 'fflate'
import UploadTab from '@/domains/trip-data/components/UploadTab.vue'
import { parseFolder } from '@/lib/trkip-format'

const SAMPLE_DIR = resolve('tests/fixtures/portugal-sample')

// What macOS adds next to each real file. It is not text.
const APPLE_DOUBLE = new Uint8Array([0, 5, 22, 7, 0, 2, 0, 0])

function sampleEntries(prefix: string): Record<string, Uint8Array> {
  return Object.fromEntries(
    readdirSync(SAMPLE_DIR).map((name) => [
      `${prefix}${name}`,
      strToU8(readFileSync(resolve(SAMPLE_DIR, name), 'utf-8')),
    ]),
  )
}

async function choose(name: string, bytes: Uint8Array) {
  const wrapper = mount(UploadTab)
  const input = wrapper.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', {
    value: [new File([new Uint8Array(bytes)], name)],
  })
  await input.trigger('change')
  await vi.waitFor(() => expect(wrapper.emitted('data')).toBeDefined())
  const data = wrapper.emitted('data')!.at(-1)![0] as Map<string, string> | null
  return { wrapper, data }
}

describe('zip upload', () => {
  it('skips the macOS entries and reads folders inside folders', async () => {
    const zip = zipSync({
      ...sampleEntries('Trips/portugal/'),
      '__MACOSX/Trips/portugal/._day-1.trkip': APPLE_DOUBLE,
      'Trips/portugal/._trip.trkip': APPLE_DOUBLE,
      '__MACOSX/Trips/portugal/day-2.trkip': APPLE_DOUBLE,
    })

    const { data } = await choose('portugal.zip', zip)

    expect([...data!.keys()].sort()).toEqual(
      Object.keys(sampleEntries('Trips/portugal/')).sort(),
    )
    expect(parseFolder(data!).data?.days).toHaveLength(7)
  })

  it('reports a damaged zip in the error box', async () => {
    const zip = zipSync(sampleEntries('')).slice(0, 200)

    const { wrapper, data } = await choose('portugal.zip', zip)

    expect(data).toBeNull()
    const alert = wrapper.get('[role="alert"]').text()
    expect(alert).toContain('portugal.zip')
    expect(alert).toContain('damaged')
  })

  it('reports two copies of one file in the error box', async () => {
    const zip = zipSync({
      'trip.trkip': strToU8('a'),
      'trip.trkip.md': strToU8('b'),
    })

    const { wrapper } = await choose('portugal.zip', zip)

    expect(wrapper.get('[role="alert"]').text()).toContain('trip.trkip')
  })

  it('lets the user choose a file with the same name again', async () => {
    const { wrapper } = await choose('notes.txt', strToU8('x'))
    const input = wrapper.get('input[type="file"]').element as HTMLInputElement

    expect(input.value).toBe('')
    expect(wrapper.get('[role="alert"]').text()).toContain('notes.txt')
  })
})
