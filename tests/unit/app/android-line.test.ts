import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SHELL = 'android/app/src/main/java/app/tabiki/shell'
const read = (file: string) => readFileSync(`${SHELL}/${file}`, 'utf8')

describe('the line of work of an Android plugin', () => {
  it('is the one that refuses a late call of a lost page', () => {
    const own = readdirSync(SHELL)
      .filter((file) => file !== 'WorkLine.java')
      .filter((file) => /Executors\.|new ThreadPoolExecutor/.test(read(file)))
    expect(own).toEqual([])
  })

  it('refuses with the words that the test on the phone looks for', () => {
    const words = /CLOSED = "(.+)"/.exec(read('WorkLine.java'))?.[1]
    const test = readFileSync('tests/app/android-lost-page.ts', 'utf8')
    expect(words).toBeTruthy()
    expect(test).toContain(`const REFUSAL = '${words}'`)
  })
})
