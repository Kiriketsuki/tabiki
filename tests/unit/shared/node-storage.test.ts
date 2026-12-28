// @vitest-environment node
import { expect, it } from 'vitest'

it('has no storage in a test without a page, so a missing stand-in fails', () => {
  expect('localStorage' in globalThis).toBe(false)
})
