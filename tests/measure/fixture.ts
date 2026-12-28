import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test as base, type BrowserContext } from '@playwright/test'
import { filesOf, SiteServer } from '../helpers/site-server'
import { receiver, type Sample } from './receiver'

export async function startTrace(folder: string) {
  const id = randomBytes(16).toString('hex')
  const parent = randomBytes(8).toString('hex')
  mkdirSync(folder, { recursive: true })
  const file = resolve(folder, id + '.jsonl')
  writeFileSync(file, '')
  const site = new SiteServer(filesOf(resolve('out/measure')))
  await site.open()
  site.receiveTraces = receiver(site.origin, id, parent, file)
  return {
    site,
    id,
    parent,
    read: () =>
      readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Sample),
    attach: (context: BrowserContext) =>
      context.addInitScript(
        ({ origin, traceparent }) => {
          if (location.origin === origin) Object.assign(window, { traceparent })
        },
        { origin: site.origin, traceparent: `00-${id}-${parent}-01` },
      ),
  }
}

export const test = base.extend<{
  recording: Awaited<ReturnType<typeof startTrace>>
}>({
  recording: async ({ browserName }, use) => {
    const trace = await startTrace(`out/spans/${browserName}`)
    try {
      await use(trace)
    } finally {
      trace.site.close()
    }
  },
  baseURL: async ({ recording }, use) => use(recording.site.origin),
  context: async ({ recording, context }, use) => {
    await recording.attach(context)
    await use(context)
  },
})
