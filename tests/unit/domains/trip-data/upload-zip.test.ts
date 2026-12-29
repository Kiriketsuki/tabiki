import { afterEach, describe, it, expect, vi } from 'vitest'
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

describe('trip files in the phone dialog', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const phone = (platform: string, native = true) =>
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => native,
      getPlatform: () => platform,
    })

  it('omits the file filter only in the Android app', () => {
    const accept = () =>
      mount(UploadTab).get('input[type="file"]').attributes('accept')
    const filter = '.trkip,.trkip.md,.zip'
    expect(accept()).toBe(filter)
    phone('android', false)
    expect(accept()).toBe(filter)
    phone('ios')
    expect(accept()).toBe(filter)
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    expect(accept()).toBe(filter)
    phone('android')
    expect(accept()).toBeUndefined()
  })

  it('reads each loose trip suffix in the app', async () => {
    phone('android')
    const trip = readFileSync(resolve(SAMPLE_DIR, 'trip.trkip'))
    for (const name of ['trip.trkip', 'trip.trkip.md']) {
      const { data } = await choose(name, trip)
      expect(data?.get('trip.trkip')).toBe(trip.toString('utf8'))
    }
  })

  it('refuses other files before reading any bytes', async () => {
    phone('android')
    const text = vi.spyOn(FileReader.prototype, 'readAsText')
    const bytes = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer')
    try {
      for (const name of ['ticket.pdf', 'trip.trkip.txt', '._trip.trkip']) {
        const { data, wrapper } = await choose(name, APPLE_DOUBLE)
        expect(data).toBeNull()
        expect(wrapper.get('[role="alert"]').text()).toContain(
          'Tabiki cannot read this kind of file.',
        )
      }
      expect(text).not.toHaveBeenCalled()
      expect(bytes).not.toHaveBeenCalled()
    } finally {
      text.mockRestore()
      bytes.mockRestore()
    }
  })
})

describe('zip upload', () => {
  it('counts only trip files in a ZIP, including Markdown', async () => {
    const entries: Record<string, Uint8Array> = {
      'photo.jpg': new Uint8Array(),
      '__MACOSX/day.trkip': APPLE_DOUBLE,
      '._trip.trkip': APPLE_DOUBLE,
    }
    for (let i = 0; i < 1000; i++) {
      entries[`day-${i}.trkip.md`] = new Uint8Array()
    }
    const read = () => choose('trip.zip', zipSync(entries, { level: 0 }))
    expect((await read()).data?.size).toBe(1000)
    entries['trip.trkip'] = new Uint8Array()
    const { wrapper, data } = await read()
    expect(data).toBeNull()
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'This trip is too large for Tabiki. It has more than 1,000 trip files.',
    )
  })

  it('checks a trip file before it starts a reader', async () => {
    const reader = vi.spyOn(FileReader.prototype, 'readAsText')
    const size = vi
      .spyOn(Blob.prototype, 'size', 'get')
      .mockReturnValue(20_000_001)
    try {
      const { data, wrapper } = await choose('trip.trkip', strToU8('trip'))
      expect(reader).not.toHaveBeenCalled()
      expect(data).toBeNull()
      expect(wrapper.get('[role="alert"]').text()).toBe(
        'This trip is too large for Tabiki. Its trip files have more than 20 MB.',
      )
    } finally {
      reader.mockRestore()
      size.mockRestore()
    }
  })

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
