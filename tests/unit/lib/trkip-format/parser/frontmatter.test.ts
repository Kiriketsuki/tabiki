// tests/unit/lib/trkip-format/parser/frontmatter.test.ts
import { describe, it, expect } from 'vitest'
import { parseFrontmatter } from '@/lib/trkip-format/parser/frontmatter'

describe('parseFrontmatter', () => {
  it('extracts YAML frontmatter and markdown body', () => {
    const input = `---
type: trip
name: Test
---

Some notes here.`

    const result = parseFrontmatter(input)
    expect(result.data).toEqual({ type: 'trip', name: 'Test' })
    expect(result.body).toBe('Some notes here.')
  })

  it('handles file with no body', () => {
    const input = `---
type: day
---`

    const result = parseFrontmatter(input)
    expect(result.data).toEqual({ type: 'day' })
    expect(result.body).toBe('')
  })

  it('handles file with empty frontmatter', () => {
    const input = `---
---
Body only.`

    const result = parseFrontmatter(input)
    expect(result.data).toEqual({})
    expect(result.body).toBe('Body only.')
  })

  it('returns error for missing opening delimiter', () => {
    const result = parseFrontmatter('no frontmatter here')
    expect(result.error).toBeDefined()
    expect(result.data).toBeNull()
  })

  it('returns error for missing closing delimiter', () => {
    const result = parseFrontmatter('---\ntype: trip\nno closing')
    expect(result.error).toBeDefined()
    expect(result.data).toBeNull()
  })

  it('preserves unknown fields in YAML', () => {
    const input = `---
type: trip
custom_field: hello
nested:
  deep: value
---`

    const result = parseFrontmatter(input)
    expect(result.data?.custom_field).toBe('hello')
    expect((result.data?.nested as Record<string, unknown>)?.deep).toBe('value')
  })
})
