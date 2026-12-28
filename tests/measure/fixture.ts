import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test as base } from '@playwright/test'
import { startTrace } from './session.ts'

export const test = base.extend<{
  recording: Awaited<ReturnType<typeof startTrace>>
}>({
  recording: async ({ browserName }, use, info) => {
    const folder = `out/spans/${browserName}`
    const trace = await startTrace(
      folder,
      info.tags.includes('@normal') ? 'dist' : 'out/measure',
    )
    try {
      await use(trace)
    } finally {
      trace.site.close()
      writeFileSync(
        resolve(folder, trace.id + '.attempt.json'),
        JSON.stringify({
          sample: info.tags.includes('@sample'),
          retry: info.retry,
          passed: info.status === 'passed',
        }),
      )
    }
  },
  baseURL: async ({ recording }, use) => use(recording.site.origin),
  context: async ({ recording, context }, use) => {
    await recording.attach(context)
    await use(context)
  },
})
