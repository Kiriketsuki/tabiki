// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

interface Job {
  uses?: string
  steps?: { id?: string; if?: string; run?: string }[]
  outputs?: Record<string, string>
  with?: Record<string, unknown>
  needs?: string | string[]
  strategy?: { matrix: { part: string } }
}

function workflow(name: string) {
  const source = readFileSync(`.github/workflows/${name}.yml`, 'utf8')
  expect(source).not.toContain('secrets.')
  expect(source).not.toContain('secrets:')
  expect(source).not.toContain('test-app.yml')
  const file = parse(source) as {
    on: Record<string, unknown>
    permissions: Record<string, string>
    jobs: Record<string, Job>
  }
  expect(file.permissions).toEqual({ contents: 'read' })
  return file
}

it('runs on a release tag or by hand, never on a branch push', () => {
  expect(workflow('release-app').on).toEqual({
    push: { tags: ['v[0-9]+.[0-9]+.[0-9]+'] },
    workflow_dispatch: null,
  })
})

// Both store runners have Bash. Windows can have only the WSL launcher.
it.skipIf(process.platform === 'win32')(
  'uses the tag that started the run even with two tags on a commit',
  () => {
    const lines = execFileSync('bash', ['scripts/app-version.sh'], {
      env: { ...process.env, GITHUB_REF: 'refs/tags/v2.13.4' },
      encoding: 'utf8',
    })
    expect(lines.split('\n')).toContain('APP_VERSION=2.13.4')
  },
)

it('runs both store builds and the iPhone checks under the store name', () => {
  const { jobs } = workflow('release-app')
  const files = ['play-bundle', 'iphone-archive', 'iphone-app']
  for (const file of files) {
    expect(workflow(file).on).toHaveProperty('workflow_call')
    expect(Object.values(jobs)).toContainEqual(
      expect.objectContaining({ uses: `./.github/workflows/${file}.yml` }),
    )
  }
  expect(jobs.android.with).toEqual({ release: true })
  expect(jobs.iphone.with).toEqual({ release: true })
  for (const name of ['play-bundle', 'iphone-app']) {
    expect(workflow(name).on.workflow_call).toMatchObject({
      inputs: { release: { type: 'boolean', default: false } },
    })
  }
  expect(jobs.next.needs).toEqual(['version', 'android', 'archive', 'iphone'])
})

it('stops before the download if either phone skipped its tests', () => {
  const { jobs } = workflow('release-app')
  const files = jobs.next.steps?.find((step) => step.id === 'files')
  for (const job of ['android', 'iphone']) {
    expect(files?.if).toContain(`needs.${job}.outputs.phone == 'success'`)
  }
  const play = workflow('play-bundle')
  expect(play.on.workflow_call).toMatchObject({
    outputs: { phone: { value: '${{ jobs.phone.outputs.checked }}' } },
  })
  expect(play.jobs.phone.outputs?.checked).toBe('${{ steps.checked.outcome }}')
  const result = play.jobs.phone.steps?.find((step) => step.id === 'checked')
  expect(result?.run).toBe('test -f app-check/passed')
  const ios = workflow('iphone-app')
  expect(ios.on.workflow_call).toMatchObject({
    outputs: { phone: { value: '${{ jobs.iphone.outputs.walk }}' } },
  })
  expect(ios.jobs.iphone.outputs?.walk).toBe('${{ steps.walk.outcome }}')
  const walk = ios.jobs.iphone.steps?.find((step) => step.id === 'walk')
  expect(walk?.run).toContain('tests/app/iphone-walk.ts')
})

it('checks every Android part and also starts a phone with 16 KB pages', () => {
  function options(name: string) {
    const manual = workflow(name).on.workflow_dispatch as {
      inputs: { part: { options: string[] } }
    }
    return manual.inputs.part.options
  }
  const parts = [...options('android-app'), 'pages']
  expect(parts).toContain('both')
  expect(parts).toContain('links')
  expect(options('play-bundle')).toEqual(parts)
  const { phone } = workflow('play-bundle').jobs
  const matrix = phone.strategy?.matrix.part ?? ''
  expect(matrix).toContain("!inputs.part || inputs.part == 'all'")
  const all = /'(\["[^']+\])'/.exec(matrix)?.[1]
  expect(JSON.parse(all ?? '[]')).toEqual(
    parts.filter((name) => name !== 'all'),
  )
})

// Run the same Bash step as GitHub, with two small files in place of the apps.
it.skipIf(process.platform !== 'linux')(
  'gives checksums only when both files and all checks are there',
  () => {
    const script = workflow('release-app').jobs.next.steps?.at(-1)?.run
    if (!script) throw new Error('Missing summary step.')
    const folder = mkdtempSync(join(tmpdir(), 'tabiki-release-'))
    const store = join(folder, 'store')
    const summary = join(folder, 'summary.md')
    const run = (passed: boolean) => {
      writeFileSync(summary, '')
      const result = spawnSync('bash', ['-ec', script], {
        cwd: folder,
        env: {
          PATH: process.env.PATH,
          GITHUB_STEP_SUMMARY: summary,
          GITHUB_EVENT_NAME: 'workflow_dispatch',
          PASSED: String(passed),
        },
      })
      const text = readFileSync(summary, 'utf8')
      expect(result.stdout.toString()).toBe(text)
      return { status: result.status, text }
    }
    try {
      mkdirSync(store)
      writeFileSync(join(store, 'tabiki.aab'), 'Android')
      expect(run(true).status).toBe(1)
      writeFileSync(join(store, 'Tabiki.xcarchive.zip'), 'iPhone')
      const failure = run(false)
      expect(failure.status).toBe(1)
      expect(failure.text).toContain('Do not sign')
      expect(failure.text).not.toContain('tabiki.aab')
      const success = run(true)
      expect(success.status).toBe(0)
      expect(success.text).toContain('Run by hand')
      expect(success.text).toMatch(/[a-f0-9]{64} [ *]tabiki\.aab/)
      expect(success.text).toMatch(/[a-f0-9]{64} [ *]Tabiki\.xcarchive\.zip/)
      expect(success.text).toContain('owner must approve')
      expect(success.text).toContain('log and crash report on a signed iPhone')
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  },
)
