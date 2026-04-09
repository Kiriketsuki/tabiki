import { describe, it, expect } from 'vitest'
import { useDayExpansion } from '../use-day-expansion'

describe('useDayExpansion', () => {
  it('starts with no expanded days', () => {
    const { expandedIds } = useDayExpansion()
    expect(expandedIds.value.size).toBe(0)
  })

  it('toggle adds a day that is not expanded', () => {
    const { toggle, isExpanded } = useDayExpansion()
    toggle('day-1')
    expect(isExpanded('day-1')).toBe(true)
  })

  it('toggle removes a day that is already expanded', () => {
    const { toggle, isExpanded } = useDayExpansion()
    toggle('day-1')
    toggle('day-1')
    expect(isExpanded('day-1')).toBe(false)
  })

  it('expand adds a day', () => {
    const { expand, isExpanded } = useDayExpansion()
    expand('day-1')
    expect(isExpanded('day-1')).toBe(true)
  })

  it('expand is idempotent', () => {
    const { expand, expandedIds } = useDayExpansion()
    expand('day-1')
    expand('day-1')
    expect(expandedIds.value.size).toBe(1)
  })

  it('collapse removes a day', () => {
    const { expand, collapse, isExpanded } = useDayExpansion()
    expand('day-1')
    collapse('day-1')
    expect(isExpanded('day-1')).toBe(false)
  })

  it('collapse is idempotent', () => {
    const { collapse, expandedIds } = useDayExpansion()
    collapse('day-1')
    expect(expandedIds.value.size).toBe(0)
  })

  it('expandAll expands all given IDs', () => {
    const { expandAll, isExpanded } = useDayExpansion()
    expandAll(['day-1', 'day-2', 'day-3'])
    expect(isExpanded('day-1')).toBe(true)
    expect(isExpanded('day-2')).toBe(true)
    expect(isExpanded('day-3')).toBe(true)
  })

  it('collapseAll clears all expanded days', () => {
    const { expandAll, collapseAll, expandedIds } = useDayExpansion()
    expandAll(['day-1', 'day-2'])
    collapseAll()
    expect(expandedIds.value.size).toBe(0)
  })

  it('each mutation creates a new Set (immutable pattern)', () => {
    const { expandedIds, toggle } = useDayExpansion()
    const before = expandedIds.value
    toggle('day-1')
    const after = expandedIds.value
    expect(after).not.toBe(before)
  })
})
