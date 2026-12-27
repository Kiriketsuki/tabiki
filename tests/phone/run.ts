/**
 * Walks through Tabiki in the browser of a virtual phone.
 * node tests/phone/run.ts <android|iphone> <address, or folder of a built app>
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { Page } from './page.ts'
import { AndroidPhone, IPhone } from './phones.ts'
import { builtSite, liveSite } from './site.ts'
import { STEPS, type Facts } from './walk.ts'

const OUT = 'phone-check'

interface Result {
  readonly step: string
  readonly seconds: number
  readonly facts: Facts
  readonly fault?: string
}

const [kind, target] = process.argv.slice(2)
const site = existsSync(target) ? builtSite(target) : liveSite(target)
const phone =
  kind === 'iphone'
    ? new IPhone(site, process.env['UDID'] ?? '')
    : new AndroidPhone(site)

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
    phone.picture(
      `${OUT}/${number}-${name.toLowerCase().replaceAll(' ', '-')}.png`,
    )
    results.push({ step: name, seconds, facts, fault })
    console.log(JSON.stringify(results.at(-1)))
    if (fault && isBase) break
  }
  await page.driver.end()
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
