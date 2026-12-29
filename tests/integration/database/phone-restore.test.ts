// @vitest-environment node
import { expect, it } from 'vitest'
import { device } from '@test/helpers/backup-device'
import { twoTrips } from '@test/app/walk/backup'
import { checkCopies, type Copies } from '@test/app/walk/check-copies'

async function phone() {
  const storage = await device()
  const { sql, files } = storage
  const check = (left: Copies) =>
    checkCopies(left, {
      rows: (query) =>
        Promise.resolve(sql.prepare(query).all().map(Object.values)),
      paths: () => Promise.resolve([...files.keys()]),
      get: (path) => Promise.resolve(files.get(path)),
    })
  return { ...storage, check }
}

it('offers one changed trip and verifies both choices, including equal-size files', async () => {
  const { backup, sql, check } = await phone()
  try {
    const { edited, original } = await twoTrips()
    const questions: string[] = []
    const answer = (replace: boolean) =>
      backup.restore(edited, (question) => {
        expect(question.total).toBe(1)
        const names = question.sections.flatMap((section) =>
          section.lines.flatMap((line) => line.names),
        )
        expect(names).toEqual(['Other flight', 'other.pdf'])
        questions.push(question.device)
        return replace
      })
    expect(await backup.restore(original, () => false)).toBe(2)
    await check('original')
    await expect(check('edited')).rejects.toThrow()
    expect(await answer(false)).toBe(0)
    await check('original')
    expect(await answer(true)).toBe(1)
    await check('edited')
    await expect(check('original')).rejects.toThrow()
    expect(await answer(false)).toBe('identical')
    await check('edited')
    expect(questions).toEqual(['Other sample', 'Other sample'])
  } finally {
    sql.close()
  }
})

it('rejects a missing, wrong or extra file and a booking on the wrong trip', async () => {
  const { backup, sql, files, check } = await phone()
  try {
    expect(await backup.restore((await twoTrips()).edited, () => false)).toBe(2)
    await check('edited')
    const original = new Map(files)
    expect(original.size).toBe(4)
    for (const [path, bytes] of original) {
      files.delete(path)
      await expect(check('edited')).rejects.toThrow()
      files.set(path, new Blob([new Uint8Array(bytes.size)]))
      await expect(check('edited')).rejects.toThrow()
      files.set(path, bytes)
    }

    files.set('extra.pdf', new Blob(['edit']))
    await expect(check('edited')).rejects.toThrow('files on the phone')
    files.delete('extra.pdf')
    sql.exec(
      "UPDATE bookings SET trip_id = 'portugal-sample' WHERE id = 'other-flight'",
    )
    await expect(check('edited')).rejects.toThrow('booking codes')
  } finally {
    sql.close()
  }
})
