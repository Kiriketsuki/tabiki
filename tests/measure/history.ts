import { ok } from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { browsers, readExtra, steps, type Run } from './numbers.ts'

const repo = 'https://github.com/Kiriketsuki/tabiki'
const names = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' }
const latest = (a: Run, b: Run) => b.run - a.run || b.attempt - a.attempt

type Judgment = {
  run: number
  at: string
  alarms: unknown[]
  watch: unknown[]
  missing: unknown[]
}
type HistoryRun = Run & {
  judgment?: { alarms: number; watch: number; missing: number }
}

export function withJudgment(run: Run, result: Judgment) {
  ok(result.run === run.run && result.at === run.at)
  const { alarms, watch, missing } = result
  ok([alarms, watch, missing].every(Array.isArray))
  return {
    ...run,
    judgment: {
      alarms: alarms.length,
      watch: watch.length,
      missing: missing.length,
    },
  }
}

function verdict(run: HistoryRun) {
  if (!run.judgment) return ''
  const { alarms, watch, missing } = run.judgment
  ok([alarms, watch, missing].every((n) => Number.isSafeInteger(n) && n >= 0))
  const count = alarms
    ? alarms + (alarms === 1 ? ' alarm' : ' alarms')
    : 'No alarm'
  const gap = missing
    ? ' ' + missing + (missing === 1 ? ' needs' : ' need') + ' more runs.'
    : ''
  return `<p class="verdict"><strong>${count}, ${watch} to watch.</strong>${gap}</p>`
}

function measureName(name: string) {
  if (name === 'packages.known') return 'Known package faults'
  return name[0].toUpperCase() + name.slice(1).replace(/[.-]+/g, ' ')
}

export function latestRuns(history: HistoryRun[]) {
  return [...history]
    .sort(latest)
    .filter((run, i, all) => !i || all[i - 1].run !== run.run)
}

export function recent(folder: string): HistoryRun[] {
  if (!existsSync(folder)) return []
  return readdirSync(folder)
    .filter((name) => /^\d+-\d+\.json$/.test(name))
    .map(
      (name) =>
        JSON.parse(readFileSync(join(folder, name), 'utf8')) as HistoryRun,
    )
    .sort(latest)
}

function row(run: Run) {
  ok(Number.isSafeInteger(run.run) && Number.isSafeInteger(run.attempt))
  ok(/^[a-f0-9]{40}$/.test(run.sha))
  const when = new Date(run.at).toISOString().slice(0, 16).replace('T', ' ')
  return `<tr><th scope="row"><a href="${repo}/actions/runs/${run.run}/attempts/${run.attempt}">${when}</a></th>
    <td><a href="${repo}/commit/${run.sha}"><code>${run.sha.slice(0, 7)}</code></a></td>`
}

function table(name: string, headers: string[], rows: string[], id = name) {
  return `<section id="${id}"><h2>${name}</h2>
    <div class="scroll" tabindex="0" role="region" aria-label="${name}">
    <table aria-label="${name}"><thead><tr>${[
      'Time (UTC)',
      'Change',
      ...headers,
    ]
      .map((text) => `<th scope="col">${text}</th>`)
      .join('')}</tr></thead>
    <tbody>${rows.join('\n')}</tbody></table></div></section>`
}

export function page(history: HistoryRun[]) {
  const runs = latestRuns(history).slice(0, 30)
  ok(runs.length)
  const metrics = runs.map((run) =>
    run.extra.map((e) => readExtra(JSON.stringify(e))),
  )
  const measures = [...new Set(metrics.flat().map((e) => e.name))].filter(
    (name) => name !== 'offline.bytes',
  )
  const other = measures.length
    ? table(
        'Other measures',
        measures.map(measureName),
        runs.map((run, i) => {
          const cells = measures.map((name) => {
            const entry = metrics[i].find((e) => e.name === name)
            return entry
              ? `<td>${entry.value.toLocaleString('en-US')} ${entry.unit}</td>`
              : '<td></td>'
          })
          return row(run) + cells.join('') + '</tr>'
        }),
        'Other',
      )
    : ''
  const tables = browsers.map((name) =>
    table(
      names[name],
      [
        'Start',
        'Database',
        'Import',
        'Save',
        'Map',
        'Flight mode',
        'Retries',
        'Offline copy',
      ],
      runs.map((run) => {
        const data = run.browsers[name]
        const cells = steps.map((step) => {
          const { p50, p95, n } = data.steps[step]
          ok(
            Number.isSafeInteger(n) &&
              n > 0 &&
              Number.isFinite(p50) &&
              Number.isFinite(p95),
          )
          return `<td><b>${p50.toFixed(1)}</b> / ${p95.toFixed(1)} <small>(${n})</small></td>`
        })
        ok(
          Number.isSafeInteger(data.retried) &&
            Number.isSafeInteger(data.tests) &&
            Number.isSafeInteger(data.offlineBytes),
        )
        return (
          row(run) +
          cells.join('') +
          `<td>${(100 * data.retryRate).toFixed(1)}% <small>(${data.retried}/${data.tests})</small></td>` +
          `<td>${data.offlineBytes.toLocaleString('en-US')} bytes</td></tr>`
        )
      }),
    ),
  )
  const summary = browsers.map((name) => {
    const values = runs.map(
      (run) => run.browsers[name].steps['flight.ready'].p50,
    )
    const max = Math.max(1, ...values)
    const bars = [...values]
      .reverse()
      .map((v) => `<i style="height:${Math.max(2, (100 * v) / max)}%"></i>`)
    return `<a href="#${names[name]}">${names[name]}<strong>${values[0].toFixed(0)} ms</strong>
      <span aria-hidden="true">${bars.join('')}</span></a>`
  })
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>Tabiki test runs</title>
<style>
${readFileSync(new URL('./history.css', import.meta.url), 'utf8')}
</style></head><body><main>
<header><b>Tabiki</b> / ${runs.length} recent ${runs.length === 1 ? 'run' : 'runs'}${other ? ' <a href="#Other">Other measures</a>' : ''}</header>
<h1>Time to flight mode</h1>
${verdict(runs[0])}
<p>Each browser shows its latest median. The bars show its runs from oldest to newest.</p>
<nav aria-label="Times by browser">${summary.join('')}</nav>
<p>Times show the <b>median</b> and the 95th percentile in milliseconds. The count follows in brackets.
Retries count each test that needed another try once. Links open GitHub.</p>
${tables.join('\n')}${other}
</main></body></html>\n`
}

if (import.meta.main) {
  const path = 'out/history/runs'
  const file = 'out/numbers/run.json'
  let run = JSON.parse(readFileSync(file, 'utf8')) as HistoryRun
  const { MEASURE_RUN, MEASURE_ATTEMPT, MEASURE_SHA } = process.env
  ok(run.run === Number(MEASURE_RUN ?? process.env.GITHUB_RUN_ID))
  ok(run.attempt === Number(MEASURE_ATTEMPT ?? process.env.GITHUB_RUN_ATTEMPT))
  ok(run.sha === (MEASURE_SHA ?? process.env.GITHUB_SHA))
  // The run preview and the history publisher use the same numbers file.
  if (existsSync('out/judge.json')) {
    run = withJudgment(
      run,
      JSON.parse(readFileSync('out/judge.json', 'utf8')) as Judgment,
    )
    writeFileSync(file, JSON.stringify(run, null, 2) + '\n')
  }
  mkdirSync(path, { recursive: true })
  writeFileSync(
    join(path, `${run.run}-${run.attempt}.json`),
    JSON.stringify(run, null, 2) + '\n',
  )
  writeFileSync('out/history/index.html', page(recent(path)))
}
