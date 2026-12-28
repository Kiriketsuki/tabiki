import type { DOMWrapper } from '@vue/test-utils'
import { expect, vi } from 'vitest'

/**
 * Presses an answer that loses something. It waits for the end of a double tap, so a
 * test waits too, as a person does.
 */
export async function pressWhenReady(
  find: () => DOMWrapper<Element> | undefined,
): Promise<void> {
  await vi.waitFor(() => {
    const button = find()
    expect(button?.exists()).toBe(true)
    expect(button?.attributes('disabled')).toBeUndefined()
  })
  await find()!.trigger('click')
}
