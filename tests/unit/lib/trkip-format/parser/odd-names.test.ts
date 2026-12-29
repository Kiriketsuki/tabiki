import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseFolder, serializeFolder } from '@/lib/trkip-format'
import { sanitizeForObsidian } from '@/lib/trkip-format/obsidian/compliance'

const SAMPLE_DIR = resolve('tests/fixtures/portugal-sample')
const STOP = "name: 'Metro to the hotel'"
const ODD_NAMES = ['% Vintage Market', '@ Fado House', '`Tile` Museum']

function sample(dayOneName?: string): Map<string, string> {
  const files = new Map(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      readFileSync(resolve(SAMPLE_DIR, name), 'utf-8'),
    ]),
  )
  if (dayOneName !== undefined) {
    files.set(
      'day-1.trkip',
      files.get('day-1.trkip')!.replace(STOP, dayOneName),
    )
  }
  return files
}

function stopNames(files: Map<string, string>): string[] {
  const { data } = parseFolder(files)
  return data?.days[0].items.map((item) => item.name) ?? []
}

const day = (lines: string): Map<string, string> =>
  new Map([
    ['trip.trkip', sample().get('trip.trkip')!],
    ['day-1.trkip', lines],
  ])

const DAY_HEAD = [
  '---',
  'type: day',
  "format_version: '1.0'",
  'trip: portugal-sample',
  "date: '2027-05-10'",
  'day_number: 1',
  'items:',
  '  - id: a',
  '    type: activity',
]

describe('names that YAML rejects', () => {
  it.each(ODD_NAMES)('imports the unquoted name %s', (name) => {
    expect(stopNames(sample(`name: ${name}`))).toContain(name)
  })

  it('imports the names in a list and in braces', () => {
    const files = day(
      [
        ...DAY_HEAD,
        '    name: Walk',
        '    location: { name: % Market }',
        'cities:',
        '  - @Lisbon',
        '---',
        '',
      ].join('\n'),
    )
    const { data } = parseFolder(files)
    expect(data?.days[0].items[0].location?.name).toBe('% Market')
    expect(data?.days[0].cities).toEqual(['@Lisbon'])
  })

  it('leaves text that already parses as it is', () => {
    const files = day(
      [
        ...DAY_HEAD,
        '    name: % Market',
        '    notes: |',
        '      note: % keep',
        '---',
        '',
      ].join('\n'),
    )
    const { data } = parseFolder(files)
    expect(data?.days[0].items[0].notes).toBe('note: % keep\n')
  })

  it.each(ODD_NAMES)('exports %s with quotes and imports it again', (name) => {
    const first = parseFolder(sample(`name: ${name}`)).data!
    const exported = serializeFolder(first)
    const obsidian = sanitizeForObsidian(exported).files

    for (const files of [exported, new Map(obsidian)]) {
      expect(files.get('day-1.trkip')).toContain(`name: "${name}"`)
      expect(parseFolder(files).data).toEqual(first)
    }
  })
})

describe('a file that cannot be read', () => {
  const broken = [...DAY_HEAD, '    name: a: b', '---', ''].join('\n')

  it.each([
    ['LF', broken, 10],
    ['CRLF', broken.replace(/\n/g, '\r\n'), 10],
    ['two empty lines first', `\n\n${broken}`, 12],
  ])('gives the file and the line (%s)', (_label, content, line) => {
    const [error] = parseFolder(day(content)).validation.errors
    expect(error).toMatchObject({ file: 'day-1.trkip', line })
  })

  it('gives the line of a name that starts with an asterisk', () => {
    const content = [...DAY_HEAD, '    name: *Sale', '---', ''].join('\n')
    const [error] = parseFolder(day(content)).validation.errors
    expect(error).toMatchObject({ file: 'day-1.trkip', line: 10 })
  })

  it('reads a number in a stop name as text', () => {
    const content = [...DAY_HEAD, '    name: 5', '---', ''].join('\n')
    expect(stopNames(day(content))).toEqual(['5'])
  })

  it('gives the line of a field with a wrong value', () => {
    const content = [...DAY_HEAD, '    name: {place: 5}', '---', ''].join('\n')
    const [error] = parseFolder(day(content)).validation.errors
    expect(error).toMatchObject({ code: 'MISSING_NAME', line: 10 })
  })

  it('gives the first line of the entry that lacks a field', () => {
    const content = [...DAY_HEAD, '---', ''].join('\n')
    const [error] = parseFolder(day(content)).validation.errors
    expect(error).toMatchObject({ code: 'MISSING_NAME', line: 8 })
  })

  it('gives line 1 when the file has no header', () => {
    const [error] = parseFolder(day('no header')).validation.errors
    expect(error).toMatchObject({ file: 'day-1.trkip', line: 1 })
  })
})
