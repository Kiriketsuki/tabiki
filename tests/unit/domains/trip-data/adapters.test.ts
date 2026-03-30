import { describe, it, expect } from 'vitest'
import { adaptPaste } from '@/domains/trip-data/adapters/paste-adapter'
import { adaptFiles } from '@/domains/trip-data/adapters/file-adapter'
import { adaptFolder } from '@/domains/trip-data/adapters/folder-adapter'

describe('adaptPaste', () => {
  it('wraps content as a single Map entry keyed as input.trkip', () => {
    const content = 'trip: Tokyo 2026\nslug: tokyo-2026'
    const result = adaptPaste(content)
    expect(result.size).toBe(1)
    expect(result.get('input.trkip')).toBe(content)
  })
})

describe('adaptFiles', () => {
  it('returns an empty Map for an empty array', () => {
    const result = adaptFiles([])
    expect(result.size).toBe(0)
  })

  it('preserves keys for multiple files', () => {
    const files = [
      { name: 'trip.trkip', content: 'content-a' },
      { name: 'day-01.trkip', content: 'content-b' },
    ]
    const result = adaptFiles(files)
    expect(result.size).toBe(2)
    expect(result.get('trip.trkip')).toBe('content-a')
    expect(result.get('day-01.trkip')).toBe('content-b')
  })

  it('strips .md from .trkip.md filenames', () => {
    const files = [{ name: 'trip.trkip.md', content: 'obsidian content' }]
    const result = adaptFiles(files)
    expect(result.has('trip.trkip.md')).toBe(false)
    expect(result.get('trip.trkip')).toBe('obsidian content')
  })

  it('passes .trkip files through unchanged', () => {
    const files = [{ name: 'trip.trkip', content: 'plain content' }]
    const result = adaptFiles(files)
    expect(result.get('trip.trkip')).toBe('plain content')
  })

  it('throws on key collision when both .trkip and .trkip.md exist', () => {
    const files = [
      { name: 'trip.trkip', content: 'content-a' },
      { name: 'trip.trkip.md', content: 'content-b' },
    ]
    expect(() => adaptFiles(files)).toThrow(
      'Duplicate file after extension normalization',
    )
  })

  it('passes non-trkip files through unchanged', () => {
    const files = [
      { name: 'notes.txt', content: 'some notes' },
      { name: 'photo.jpg', content: 'binary-ish' },
    ]
    const result = adaptFiles(files)
    expect(result.get('notes.txt')).toBe('some notes')
    expect(result.get('photo.jpg')).toBe('binary-ish')
  })
})

describe('adaptFolder', () => {
  it('returns an empty Map for an empty input Map', () => {
    const result = adaptFolder(new Map())
    expect(result.size).toBe(0)
  })

  it('strips .md from .trkip.md keys', () => {
    const input = new Map([['trip.trkip.md', 'content']])
    const result = adaptFolder(input)
    expect(result.has('trip.trkip.md')).toBe(false)
    expect(result.get('trip.trkip')).toBe('content')
  })

  it('passes .trkip keys through unchanged', () => {
    const input = new Map([['trip.trkip', 'content']])
    const result = adaptFolder(input)
    expect(result.get('trip.trkip')).toBe('content')
  })

  it('throws on key collision when both .trkip and .trkip.md exist', () => {
    const input = new Map([
      ['trip.trkip', 'content-a'],
      ['trip.trkip.md', 'content-b'],
    ])
    expect(() => adaptFolder(input)).toThrow(
      'Duplicate file after extension normalization',
    )
  })
})
