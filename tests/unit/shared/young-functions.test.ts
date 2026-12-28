import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { beforeEach, describe, expect, it } from 'vitest'

const functions = readFileSync('src/shared/young-functions.js', 'utf8')

describe('Issue 497: the functions that an old browser lacks', () => {
  let old: ReturnType<typeof createContext>
  const run = (code: string): unknown => runInContext(code, old)

  beforeEach(() => {
    old = createContext({})
    run('delete Promise.withResolvers')
    run('delete ArrayBuffer.prototype.transferToFixedLength')
    run(functions)
  })

  it('gives a promise with both of its ends', async () => {
    run('good = Promise.withResolvers(); good.resolve("ticket")')
    run('bad = Promise.withResolvers(); bad.reject("no ticket")')
    await expect(run('good.promise')).resolves.toBe('ticket')
    await expect(run('bad.promise')).rejects.toBe('no ticket')
  })

  it.each([
    [2, [1, 2]],
    [4, [1, 2, 3, 0]],
    ['undefined', [1, 2, 3]],
  ])('copies the bytes into a buffer of %s', (length, bytes) => {
    run(
      `copy = new Uint8Array([1, 2, 3]).buffer.transferToFixedLength(${length})`,
    )
    expect(run('Array.from(new Uint8Array(copy)).join()')).toBe(bytes.join())
  })

  it('leaves the functions of a new browser alone', () => {
    const young = createContext({})
    const own = 'Promise.withResolvers = () => "own"'
    runInContext(`${own}\n${functions}`, young)
    expect(runInContext('Promise.withResolvers()', young)).toBe('own')
  })
})
