// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Firefox for Android reports a wrong inset at the bottom. Only `--safe-bottom`
// knows that, so nothing else may read the inset.
it('reads the inset at the bottom in one place', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(vue|css|ts)$/.test(name))
    .filter((name) =>
      readFileSync(`src/${name}`, 'utf8').includes('safe-area-inset-bottom'),
    )
    .map((name) => name.replaceAll('\\', '/'))
  expect(files).toEqual(['styles/tokens.css'])
})
