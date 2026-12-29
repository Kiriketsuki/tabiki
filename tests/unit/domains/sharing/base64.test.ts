import { describe, expect, it } from 'vitest'
import { fromBase64, toBase64 } from '@/domains/sharing/services/base64'

describe('base64', () => {
  it('round-trips empty, small, and multi-chunk binary buffers', () => {
    for (const length of [0, 1, 3, 256, 70_000]) {
      const input = new Uint8Array(length)
      for (let i = 0; i < length; i++) input[i] = (i * 37 + 13) & 0xff
      const encoded = toBase64(input)
      const decoded = fromBase64(encoded)
      expect(decoded).toEqual(input)
    }
  })
})
