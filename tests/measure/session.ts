import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { BrowserContext } from '@playwright/test'
import { filesOf, SiteServer } from '../helpers/site-server.ts'
import { receiver, type Sample } from './receiver.ts'

export async function startTrace(folder: string, build = 'out/measure') {
  const id = randomBytes(16).toString('hex')
  const parent = randomBytes(8).toString('hex')
  mkdirSync(folder, { recursive: true })
  const file = resolve(folder, id + '.jsonl')
  writeFileSync(file, '')
  const site = new SiteServer(filesOf(resolve(build)))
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
