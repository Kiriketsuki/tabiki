import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('asks Android for two rights, and a third one needs a decision', () => {
  const manifest = readFileSync(
    'android/app/src/main/AndroidManifest.xml',
    'utf8',
  )
  const rights = [...manifest.matchAll(/<uses-permission[^>]*?name="([^"]+)"/g)]
  expect(rights.map(([, name]) => name)).toEqual([
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
  ])
})
