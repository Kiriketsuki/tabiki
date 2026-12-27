import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { linkFor } from '@/domains/sharing/link-address'
import { moveSide } from '@/shared/new-address'

const boot = readFileSync('public/boot.js', 'utf8')
const NEW = 'https://tabiki.app'

function setAddress(address: string): void {
  const tag = document.createElement('meta')
  tag.name = 'tabiki-new-address'
  tag.content = address
  document.head.append(tag)
}

afterEach(() => {
  document.head.replaceChildren()
  document.documentElement.removeAttribute('data-moving')
})

/** Runs boot.js at an address, and returns where it sent the page. */
function startAt(url: string): string[] {
  const { origin, pathname, hash } = new URL(url)
  const replace = vi.fn<(address: string) => void>()
  runInNewContext(boot, {
    location: { origin, pathname, hash, replace },
    document,
    localStorage: { getItem: () => null },
    navigator,
    window,
  })
  return replace.mock.calls.map(([address]) => address)
}

describe('a link of the group', () => {
  it('goes from the old address to the new one', () => {
    setAddress(NEW)
    expect(startAt('https://old.example/s#secret')).toEqual([`${NEW}/s#secret`])
    expect(document.documentElement.hasAttribute('data-moving')).toBe(true)
  })

  it.each([
    ['at the new address', NEW, `${NEW}/s#secret`],
    ['without a move', '', 'https://old.example/s#secret'],
    ['on another page', NEW, 'https://old.example/settings#secret'],
    ['without a secret', NEW, 'https://old.example/s'],
  ])('stays %s', (_when, address, url) => {
    if (address) setAddress(address)
    expect(startAt(url)).toEqual([])
    expect(document.documentElement.hasAttribute('data-moving')).toBe(false)
  })

  it('has the new address from the start', () => {
    expect(linkFor('secret')).toBe(`${window.location.origin}/s#secret`)
    setAddress(NEW)
    expect(linkFor('secret')).toBe(`${NEW}/s#secret`)
  })
})

describe('the phone app', () => {
  beforeEach(() => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    setAddress(NEW)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('never offers the move, and opens a link itself', () => {
    expect(moveSide()).toBeNull()
    expect(startAt('https://localhost/s#secret')).toEqual([])
  })

  it('sends a link with the new address', () => {
    expect(linkFor('secret')).toBe(`${NEW}/s#secret`)
  })
})

it('knows both sides of the move', () => {
  expect(moveSide()).toBeNull()
  setAddress(NEW)
  expect(moveSide()).toBe('old')
  document.head.replaceChildren()
  setAddress(window.location.origin)
  expect(moveSide()).toBe('new')
})
