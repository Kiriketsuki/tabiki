// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { phoneFiles } from '@/domains/booking/services/phone-files'
import { fakeTripFiles } from '@test/helpers/phone-files'
import { FILE_RULES, PHONE_FILE_RULES } from '../../app/database/file-rules'

describe('The files of the phone', () => {
  it.each([...FILE_RULES, ...PHONE_FILE_RULES])(
    '$name',
    async ({ check }) => {
      const { phone, read } = fakeTripFiles()
      await check(phoneFiles(phone, read))
      // The largest file needs some seconds on a busy machine.
    },
    30_000,
  )

  it('keeps nothing of a file when a piece fails', async () => {
    const { phone, read, files, waiting } = fakeTripFiles()
    let pieces = 0
    const store = phoneFiles(
      {
        ...phone,
        append: (call) =>
          ++pieces === 2
            ? Promise.reject(new Error('No space left on device'))
            : phone.append(call),
      },
      read,
    )
    const file = new Blob([new Uint8Array(2_000_000)])
    await expect(store.add('a/b.pdf', file)).rejects.toThrow('No space')
    expect(files.size).toBe(0)
    expect(waiting.size).toBe(0)
  })

  it('refuses a file that the phone gives only in part', async () => {
    const { phone } = fakeTripFiles()
    const store = phoneFiles(phone, () => Promise.resolve(new Blob(['ab'])))
    await store.add('a/b.pdf', new Blob(['abc']))
    await expect(store.get('a/b.pdf')).rejects.toThrow('whole file')
  })
})
