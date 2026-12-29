import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const manifest = readFileSync(
  'android/app/src/main/AndroidManifest.xml',
  'utf8',
)

it('asks Android for two rights, and a third one needs a decision', () => {
  const rights = [...manifest.matchAll(/<uses-permission[^>]*?name="([^"]+)"/g)]
  expect(rights.map(([, name]) => name)).toEqual([
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
  ])
})

it('can find the camera for a still photo on Android 11 and later', () => {
  const xml = new DOMParser().parseFromString(manifest, 'application/xml')
  const actions = xml.querySelectorAll('queries > intent > action')
  expect(
    [...actions].map((action) => action.getAttribute('android:name')),
  ).toEqual(['android.media.action.IMAGE_CAPTURE'])
})
