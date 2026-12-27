import { spawn, type ChildProcess } from 'node:child_process'
import { resolve } from 'node:path'
import { loadConfiguration, runCucumber } from '@cucumber/cucumber/api'

const BASE_URL = process.env.BDD_BASE_URL ?? 'http://127.0.0.1:4173'
const DEFAULT_FEATURE_PATHS = ['features/**/*.feature']

async function serverIsReady(): Promise<boolean> {
  try {
    const response = await fetch(BASE_URL)
    return response.ok
  } catch {
    return false
  }
}

async function waitForServer(timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    if (await serverIsReady()) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw new Error(`Preview server did not become ready at ${BASE_URL}`)
}

function startPreview(): ChildProcess {
  // Node runs the Vite script itself. It refuses to start `npm.cmd` without a
  // shell on Windows.
  return spawn(
    process.execPath,
    [
      resolve('node_modules/vite/bin/vite.js'),
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      '4173',
      '--strictPort',
    ],
    {
      detached: process.platform !== 'win32',
      env: process.env,
      stdio: 'inherit',
      windowsHide: true,
    },
  )
}

function stopPreview(preview: ChildProcess | null): void {
  if (!preview?.pid || preview.killed) return

  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(preview.pid), '/t', '/f'], {
      stdio: 'ignore',
      windowsHide: true,
    })
    return
  }

  try {
    process.kill(-preview.pid, 'SIGTERM')
  } catch {
    preview.kill('SIGTERM')
  }
}

async function main(): Promise<void> {
  const featurePaths = process.argv.slice(2)
  let preview: ChildProcess | null = null

  try {
    if (!(await serverIsReady())) {
      preview = startPreview()
      await waitForServer()
    }

    let startedScenarios = 0
    const { runConfiguration } = await loadConfiguration({
      file: false,
      provided: {
        paths: featurePaths.length > 0 ? featurePaths : DEFAULT_FEATURE_PATHS,
        tags: process.env.BDD_TAGS ?? 'not @legacy',
        require: [
          'tests/steps/support/world.ts',
          'tests/steps/support/hooks.ts',
          'tests/steps/**/*.steps.ts',
        ],
        requireModule: [resolve('tests/steps/support/raw-require.cjs'), 'tsx'],
        format: [process.stdout.isTTY ? 'progress-bar' : 'progress'],
        formatOptions: {
          snippetInterface: 'async-await',
        },
      },
    })

    const result = await runCucumber(
      runConfiguration,
      undefined,
      (envelope) => {
        if (envelope.testCaseStarted) startedScenarios += 1
      },
    )

    if (startedScenarios === 0) {
      console.error('BDD gate failed: no active scenarios were executed.')
      process.exitCode = 1
    } else {
      process.exitCode = result.success ? 0 : 1
    }
  } finally {
    stopPreview(preview)
  }
}

void main()
