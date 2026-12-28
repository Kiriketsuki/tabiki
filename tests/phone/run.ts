/**
 * Walks through Tabiki in the browser of a virtual phone.
 * node tests/phone/run.ts <android|chrome> [folder of a repository with a built app]
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { ChromePhone } from './chrome.ts'
import { Page } from './page.ts'
import { AndroidPhone, OUT } from './phones.ts'
import { builtSite, liveSite } from './site.ts'
import { STEPS, type Facts } from './walk.ts'

/** The screen of a virtual phone shows a new page later than the page itself. */
const PAINT_TIME = 2500

interface Result {
  readonly step: string
  readonly seconds: number
  readonly facts: Facts
  readonly fault?: string
}

const [kind, folder] = process.argv.slice(2)
const site = folder
  ? builtSite(folder)
  : liveSite(process.env['LIVE_SITE'] ?? '')
const phone = kind === 'chrome' ? new ChromePhone(site) : new AndroidPhone(site)

function tableOf(results: readonly Result[]): string {
  const rows = results.map(({ step, seconds, facts, fault }) => {
    const found = Object.entries(facts).map(
      ([name, value]) => `${name}: ${value}`,
    )
    const text = [...(fault ? [`**${fault}**`] : []), ...found]
      .join('<br>')
      .replaceAll('|', '\\|')
      .replaceAll('\n', '<br>')
    return `| ${fault ? 'Fault' : 'OK'} | ${step} | ${seconds.toFixed(1)} s | ${text} |`
  })
  return [
    `## ${phone.name}`,
    '',
    '| Result | Step | Time with the driver | Found |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n')
}

mkdirSync(OUT, { recursive: true })
const results: Result[] = []
try {
  await site.open()
  const page = new Page(await phone.start())
  for (const [index, { name, run, isBase }] of STEPS.entries()) {
    const start = performance.now()
    let facts: Facts = {}
    let fault: string | undefined
    try {
      facts = (await run(page, phone)) ?? {}
    } catch (error) {
      fault = String(error)
    }
    const seconds = (performance.now() - start) / 1000
    const number = String(index + 1).padStart(2, '0')
    results.push({ step: name, seconds, facts, fault })
    console.log(JSON.stringify(results.at(-1)))
    await wait(PAINT_TIME)
    phone.picture(`${number}-${name.toLowerCase().replaceAll(' ', '-')}`)
    if (fault && isBase) break
  }
} catch (error) {
  results.push({
    step: 'The walk',
    seconds: 0,
    facts: {},
    fault: String(error),
  })
} finally {
  phone.stop()
  site.close()
  const table = tableOf(results)
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2))
  writeFileSync(`${OUT}/results.md`, table)
  const summary = process.env['GITHUB_STEP_SUMMARY']
  if (summary) appendFileSync(summary, table)
}
if (results.some(({ fault }) => fault)) process.exitCode = 1
