// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

interface Job {
  uses?: string
  with?: Record<string, unknown>
  needs?: string | string[]
  strategy?: { matrix: { part: string[] } }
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
  expect(jobs.iphone.with).toEqual({ store: true })
  expect(jobs.next.needs).toEqual(['version', 'android', 'archive', 'iphone'])
})

it('checks every Android part and also starts a phone with 16 KB pages', () => {
  const { workflow_dispatch: manual } = workflow('android-app').on
  const { inputs } = manual as { inputs: { part: { options: string[] } } }
  const parts = inputs.part.options.filter((name) => name !== 'all')
  expect(parts).toContain('both')
  const { phone } = workflow('play-bundle').jobs
  expect(phone.strategy?.matrix.part).toEqual([...parts, 'pages'])
})
