import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PhoneCopyWords from '@/domains/trip-data/components/PhoneCopyWords.vue'
import { phoneBackupState, type PhoneCopy } from '@/shared/phone-backup'

vi.mock('@/shared/phone-backup')

async function wordsFor(copy: PhoneCopy): Promise<string> {
  vi.mocked(phoneBackupState).mockResolvedValue({ wasRestored: false, copy })
  const words = mount(PhoneCopyWords)
  await flushPromises()
  return words.text()
}

describe('The words about the copy of the phone', () => {
  it('say on an iPhone that Apple can open a normal copy', async () => {
    const words = await wordsFor('at-apple')
    expect(words).toContain('Apple holds the key of a normal iCloud backup')
    expect(words).toContain('Advanced Data Protection')
  })

  it('do not name Apple on Android', async () => {
    for (const copy of ['possible', 'no-lock', 'old-phone'] as const)
      expect(await wordsFor(copy)).not.toContain('Apple')
  })
})
