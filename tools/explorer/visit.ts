import { ok } from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium, type Browser } from 'playwright'
import type { TracePage } from '../../tests/measure/browser.ts'
import { startTrace } from '../../tests/measure/session.ts'
import { explore } from './explore.ts'
import {
  delivered,
  faults,
  type Fault,
  type Engine,
  type Trip,
} from './walk.ts'

ok(process.env.GITHUB_ACTIONS === 'true' && process.cwd() === '/work')
ok(
  Object.values(networkInterfaces())
    .flat()
    .every((entry) => entry?.internal),
)

const engine = process.argv[2] as Engine
const seed = Number(process.argv[3])
ok(['chromium', 'blood', 'playwright'].includes(engine))
ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff)
const mode = process.argv[4]
const fault = process.argv[5] as Fault | undefined
ok(
  mode === 'normal' ||
    ((mode === 'plant' || mode === 'repaired') &&
      fault &&
      faults.includes(fault)),
)
const trial: Trip = { engine, seed, path: [], words: [], screen: '' }
const start = performance.now()
let stage = 'launch'
let browser: Browser | undefined
const trace = await startTrace('/proof')
try {
  const options = {
    engine,
    executablePath:
      engine === 'blood' ? '/opt/blood-browser' : chromium.executablePath(),
    chromiumSandbox: engine === 'chromium' ? false : undefined,
    // Match Playwright's software WebGL renderer on the isolated Linux runner.
    args: engine === 'chromium' ? ['--enable-unsafe-swiftshader'] : undefined,
    headless: true,
    timeout: 15_000,
  }
  if (engine === 'playwright') {
    ok(
      !existsSync(
        '/work/tools/explorer/node_modules/bloodwright-core/package.json',
      ),
    )
    browser = await chromium.launch({
      executablePath: options.executablePath,
      timeout: options.timeout,
    })
  } else {
    const packageName = 'bloodwright-core'
    const driver = (await import(packageName)) as typeof import('playwright')
    browser = await driver.chromium.launch(options)
  }
  stage = 'context'
  const context = await browser.newContext({
    baseURL: trace.site.origin,
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    reducedMotion: 'reduce',
    acceptDownloads: false,
  })
  context.setDefaultTimeout(8_000)
  await trace.attach(context)
  const page = await context.newPage()
  stage = 'sample'
  await explore(
    page,
    trial,
    mode,
    (name) => {
      stage = name
    },
    fault,
  )
  if (mode === 'plant') ok(trial.path.length && trial.fault === fault)
  if (mode === 'repaired') ok(trial.path.length && !trial.fault)
  stage = 'picture'
  await page.screenshot({ path: '/proof/page.png', timeout: 10_000 })
  stage = 'trace'
  // Keep the page alive until the receiver has all spans up to the picture.
  const finished = await page.evaluate(
    () => (window as TracePage).finishedSpans,
  )
  const deadline = performance.now() + 5_000
  while (!delivered(finished, trace.read())) {
    ok(performance.now() < deadline, 'The trace missed a finished span.')
    await wait(50)
  }
  await context.close()
  const spans = trace.read()
  ok(
    spans.some((s) => s.name === 'import' && !s.error) ||
      (trial.fault === 'page-error' && spans.length > 0),
  )
  stage = 'complete'
} finally {
  if (engine === 'playwright' && stage !== 'complete')
    console.log(
      `Stage ${stage}, steps ${trial.path.length}, fault ${trial.fault ?? 'none'}`,
    )
  await browser?.close().catch(() => {})
  trace.site.close()
  // Each container runs once, so the peak covers Node and the browser together.
  const memory = '/sys/fs/cgroup/memory.peak'
  const peakBytes = Number(
    readFileSync(
      existsSync(memory)
        ? memory
        : '/sys/fs/cgroup/memory/memory.max_usage_in_bytes',
      'utf8',
    ),
  )
  const ms = Math.round(performance.now() - start)
  writeFileSync(
    '/proof/visit.json',
    JSON.stringify({ ...trial, stage, ms, peakBytes, trace: trace.id }),
  )
}
