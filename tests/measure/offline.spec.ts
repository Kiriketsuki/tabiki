import { writeFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import { stubNetwork } from '../helpers/real-database'
import { test } from './fixture'

test(
  'the normal app keeps its own files and sends no spans',
  { tag: '@normal' },
  async ({ browserName, page, recording }) => {
    await stubNetwork(page)
    let contacted = false
    page.on('request', (request) => {
      if (request.url().includes('/v1/traces')) contacted = true
    })
    await page.goto('/')
    await expect(
      page.getByText('Tabiki now works without a signal.'),
    ).toBeVisible({ timeout: 45_000 })
    const bytes = await page.evaluate(async () => {
      await navigator.serviceWorker.ready
      const names = (await caches.keys()).filter((key) =>
        key.includes('workbox-precache'),
      )
      let size = 0
      for (const name of names) {
        const copy = await caches.open(name)
        for (const request of await copy.keys()) {
          const response = await copy.match(request)
          if (!response) throw new Error('Missing file in the offline copy.')
          size += (await response.arrayBuffer()).byteLength
        }
      }
      return size
    })
    expect(bytes).toBeGreaterThan(0)
    expect(await page.evaluate(() => 'finishedSpans' in window)).toBe(false)
    expect(recording.read()).toEqual([])
    expect(contacted).toBe(false)
    writeFileSync(`out/spans/${browserName}/offline.txt`, String(bytes))
  },
)
