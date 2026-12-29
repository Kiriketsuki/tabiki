// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Audit } from '@test/app/links/audit'
import {
  checkSwitcher,
  hasCover,
  takeCover,
} from '@test/app/iphone-link-pictures'

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }))
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  return { ...real, readFileSync: vi.fn(real.readFileSync) }
})

let library: string
const open = async () => {}
const fail = (): never => {
  throw new Error('private path or contents')
}

beforeEach(() => {
  library = mkdtempSync(join(tmpdir(), 'switcher-'))
  mkdirSync(join(library, 'SplashBoard', 'nested'), { recursive: true })
})
afterEach(() => {
  rmSync(library, { recursive: true, force: true })
})

it('reads both app switcher folders, including their subfolders', async () => {
  const sample = 'only-a-made-up-value-to-test-a-file-in-the-switcher'
  const audit = new Audit(sample)
  writeFileSync(join(library, 'SplashBoard', 'nested', 'first'), sample)
  mkdirSync(join(library, 'Saved Application State'))
  writeFileSync(
    join(library, 'Saved Application State', 'next'),
    'another picture',
  )
  writeFileSync(join(library, 'unrelated'), 'another file')
  const inspected = vi.spyOn(audit, 'inspect')
  expect(await checkSwitcher(library, open, audit)).toBe(2)
  expect(inspected).toHaveBeenCalledTimes(2)
  expect(() => audit.finish()).toThrow(/^Private text in app switcher$/)
})

it('reports only the failing step and requires evidence on every visit', async () => {
  const audit = new Audit()
  const file = join(library, 'SplashBoard', 'nested', 'picture')
  writeFileSync(file, 'test')
  expect(await checkSwitcher(library, open, audit)).toBe(1)
  await expect(checkSwitcher(library, fail, audit)).rejects.toThrow(
    /^opening Settings$/,
  )
  await expect(
    checkSwitcher(join(library, 'private'), open, audit),
  ).rejects.toThrow(/^listing app switcher files$/)
  vi.mocked(readFileSync).mockImplementationOnce(fail)
  await expect(checkSwitcher(library, open, audit)).rejects.toThrow(
    /^reading an app switcher file$/,
  )
  await expect(checkSwitcher(library, open, { inspect: fail })).rejects.toThrow(
    /^checking an app switcher file$/,
  )
  writeFileSync(file, '')
  await expect(checkSwitcher(library, open, audit)).rejects.toThrow(
    /^finding app switcher files$/,
  )
  rmSync(file)
  await expect(checkSwitcher(library, open, audit)).rejects.toThrow(
    /^finding app switcher files$/,
  )
})

/** A small BMP with a status bar and a dark band for each part of the cover. */
function picture(rows: number[], height = 100) {
  const bytes = Buffer.alloc(54 + 100 * 60 * 3)
  bytes.write('BM')
  bytes.writeUInt32LE(54, 10)
  bytes.writeInt32LE(60, 18)
  bytes.writeInt32LE(height, 22)
  bytes.writeUInt16LE(24, 28)
  bytes.fill(255, 54)
  for (const y of [4, ...rows]) {
    const start = 54 + (height > 0 ? 99 - y : y) * 180
    bytes.fill(0, start + 30, start + 130)
  }
  return bytes
}

it('ignores the status bar and needs the message and the buttons', () => {
  expect(hasCover(picture([]))).toBe(false)
  expect(hasCover(picture([46, 47, 48]))).toBe(false)
  expect(hasCover(picture([82, 83, 84]))).toBe(false)
  for (const height of [-100, 100])
    expect(hasCover(picture([46, 47, 48, 82, 83, 84], height))).toBe(true)
  expect(() => hasCover(picture([]).subarray(0, 150))).toThrow()
})

it('repeats only a blank picture and never advances on a permanent blank or read error', async () => {
  const draw = vi.fn(() => Promise.resolve(true)).mockResolvedValueOnce(false)
  await takeCover(draw)
  expect(draw).toHaveBeenCalledTimes(2)
  const blank = vi.fn(() => Promise.resolve(false))
  await expect(takeCover(blank)).rejects.toThrow(/^drawing the link cover$/)
  expect(blank).toHaveBeenCalledTimes(3)
  const broken = vi.fn(fail)
  await expect(takeCover(broken)).rejects.toThrow(/^reading the link cover$/)
  expect(broken).toHaveBeenCalledTimes(1)
})
