// @vitest-environment node
import { expect, it } from 'vitest'
import { device } from '@test/helpers/backup-device'
import { twoTrips } from '@test/app/walk/backup'
import { checkCopies, type Copies } from '@test/app/walk/check-copies'

/** Try the phone check with a lost file and a file that stayed behind. */
it('can tell the tickets and pictures of the two trips apart after a delete', async () => {
  const { backup, sql, files } = await device()
  try {
    expect(await backup.restore((await twoTrips()).original, () => false)).toBe(
      2,
    )
    const check = (left: Copies) =>
      checkCopies(left, {
        rows: (query) =>
          Promise.resolve(sql.prepare(query).all().map(Object.values)),
        paths: () => Promise.resolve([...files.keys()]),
        get: (path) => Promise.resolve(files.get(path)),
      })
    await check('original')
    const original = new Map(files)
    expect(original.size).toBe(4)
    for (const [path, bytes] of original) {
      files.delete(path)
      await expect(check('original')).rejects.toThrow()
      files.set(path, new Blob([new Uint8Array(bytes.size)]))
      await expect(check('original')).rejects.toThrow()
      files.set(path, bytes)
    }

    sql.exec("DELETE FROM trips WHERE id = 'portugal-sample'")
    await expect(check('second')).rejects.toThrow()
    for (const path of files.keys())
      if (path.startsWith('sample-flight-out/')) files.delete(path)
    await check('second')
    // After a restart the trip can still have its row but lose a ticket or a small picture.
    for (const [path, bytes] of files) {
      files.set(path, new Blob([new Uint8Array(bytes.size)]))
      await expect(check('second')).rejects.toThrow()
      files.set(path, bytes)
    }
    sql.exec("UPDATE bookings SET confirmation_code = 'other'")
    await expect(check('second')).rejects.toThrow()

    sql.exec('DELETE FROM trips')
    await expect(check('none')).rejects.toThrow()
    files.clear()
    await check('none')
  } finally {
    sql.close()
  }
})
