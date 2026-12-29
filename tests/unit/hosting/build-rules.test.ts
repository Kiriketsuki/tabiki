// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface Package {
  version: string
  resolved: string
  integrity: string
}

it.each(['package-lock.json', '.github/tools/firebase/package-lock.json'])(
  '%s gives each npm package a fixed archive and a checksum',
  (lock) => {
    const { packages } = JSON.parse(readFileSync(lock, 'utf8')) as {
      packages: Record<string, Package>
    }
    const entries = Object.entries(packages).filter(([path]) => path !== '')
    expect(entries.length).toBeGreaterThan(0)
    for (const [path, entry] of entries) {
      expect(entry.version, path).toMatch(/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/)
      expect(entry.resolved, path).toMatch(
        /^https:\/\/registry\.npmjs\.org\/[^?#]+\.tgz$/,
      )
      expect(entry.integrity, path).toMatch(/^sha512-[A-Za-z0-9+/]{86}==$/)
    }
  },
)

interface Step {
  id?: string
  if?: string
  uses?: string
  with?: Record<string, unknown>
  run?: string
  'working-directory'?: string
}

interface Job {
  uses?: string
  if?: string
  needs?: string
  environment?: string | { name: string }
  permissions?: Record<string, string>
  steps?: Step[]
}

interface Workflow {
  on: string | string[] | Record<string, unknown>
  permissions?: Record<string, string>
  jobs: Record<string, Job>
}

const folder = '.github/workflows'
const read = (file: string) =>
  parse(readFileSync(`${folder}/${file}`, 'utf8')) as Workflow
const workflows = readdirSync(folder)
  .filter((file) => /\.ya?ml$/.test(file))
  .map((file) => ({ file, workflow: read(file) }))

function events({ on }: Workflow): string[] {
  if (typeof on === 'string') return [on]
  return Array.isArray(on) ? on : Object.keys(on)
}

it('uses full commits for external actions and reusable workflows', () => {
  for (const { file, workflow } of workflows) {
    for (const [name, job] of Object.entries(workflow.jobs)) {
      for (const { uses } of [job, ...(job.steps ?? [])]) {
        if (uses === undefined || uses.startsWith('./')) continue
        expect(uses, `${file}/${name}`).toMatch(/^[^@\s]+@[a-f0-9]{40}$/)
      }
    }
  }
})

describe('the rights of a pull request', () => {
  for (const { file, workflow } of workflows) {
    const triggers = events(workflow)
    if (!triggers.some((name) => name.startsWith('pull_request'))) continue

    it(`${file} reads the code without a sign-in after checkout`, () => {
      expect(triggers).not.toContain('pull_request_target')
      for (const [name, job] of Object.entries(workflow.jobs)) {
        const rights = job.permissions ?? workflow.permissions
        expect(rights, name).toEqual({ contents: 'read' })
        expect(job.environment, name).toBeUndefined()
        for (const { uses, with: inputs } of job.steps ?? []) {
          if (uses?.startsWith('actions/checkout@')) {
            expect(inputs?.['persist-credentials'], name).toBe(false)
          }
        }
      }
    })
  }
})

it.each(['android-app.yml', 'play-bundle.yml', 'iphone-app.yml'])(
  '%s skips phones for drafts and keeps the manual and release checks',
  (file) => {
    const { on, jobs } = read(file)
    const phoneRun =
      (file === 'android-app.yml' ? '' : 'inputs.release || ') +
      "github.event_name == 'workflow_dispatch' || " +
      "(github.event_name == 'pull_request' && !github.event.pull_request.draft)"
    expect(on).toMatchObject({
      pull_request: {
        types: ['opened', 'synchronize', 'reopened', 'ready_for_review'],
      },
      workflow_dispatch: { inputs: { part: { default: 'all' } } },
    })

    if (file !== 'iphone-app.yml') {
      const phones = Object.values(jobs).filter((job) =>
        job.steps?.some(
          (step) => step.uses === './.github/actions/android-phone',
        ),
      )
      expect(phones.map((job) => job.if)).toEqual([phoneRun])
      return
    }

    // The same Mac builds the app and then runs the simulator.
    const steps = jobs.iphone.steps ?? []
    expect(steps.find((step) => step.id === 'phone')?.if).toBe(phoneRun)
    // The package check must run even on a draft. Only the walks need a phone.
    const check = 'python3 tests/app/iphone-archive.py --app "$app"'
    const checks = steps.filter((step) => step.run?.includes(check))
    expect(checks.map((step) => step.if)).toEqual([undefined])
    const calls = steps.filter((step) =>
      step.run?.replace(check, '').includes('tests/app/iphone'),
    )
    expect(calls.map((step) => step.if)).toEqual(
      ['links', 'stores', 'database', 'database', 'walk', 'lost-page'].map(
        (part) =>
          `steps.phone.outcome == 'success' && contains(fromJSON('["", "all", "${part}"]'), inputs.part || '')`,
      ),
    )
  },
)

it.each([
  ['test-app', 'test-app.yml/sign'],
  ['play-upload', 'release-app.yml/sign-android'],
])('gives just one signing job access to %s', (target, expected) => {
  const jobs = workflows.flatMap(({ file, workflow }) =>
    Object.entries(workflow.jobs).flatMap(([job, { environment }]) => {
      const name =
        typeof environment === 'string' ? environment : environment?.name
      return name === target ? [`${file}/${job}`] : []
    }),
  )
  expect(jobs).toEqual([expected])
})

it('installs the publishing tool from its own lock before sign-in', () => {
  const publish = read('publish.yml')
  const { build, publish: job } = publish.jobs
  expect(build.if).toBe("github.ref == 'refs/heads/main'")
  expect(job.needs).toBe('build')
  for (const step of [...(build.steps ?? []), ...(job.steps ?? [])]) {
    if (step.uses) expect(step.uses).toMatch(/@[a-f0-9]{40}$/)
  }
  const steps = job.steps ?? []
  const install = steps.findIndex((step) => step.run?.startsWith('npm ci '))
  const signIn = steps.findIndex((step) =>
    step.uses?.startsWith('google-github-actions/auth@'),
  )
  expect(install).toBeGreaterThanOrEqual(0)
  expect(steps[install]['working-directory']).toBe('.github/tools/firebase')
  expect(steps[install].run).toContain('--ignore-scripts')
  expect(signIn).toBeGreaterThan(install)
  const tool = '.github/tools/firebase/node_modules/.bin/firebase'
  const commands = steps
    .slice(signIn + 1)
    .map((step) => step.run?.split(' ', 2))
  expect(commands).toEqual([
    [tool, 'hosting:channel:deploy'],
    [tool, 'deploy'],
  ])
})

it('signs the test app in a separate job, and only a tested one gets the link', () => {
  const workflow = read('test-app.yml')
  const { build, sign, publish } = workflow.jobs
  expect(events(workflow)).toEqual(['workflow_dispatch'])
  const isMain = "github.ref == 'refs/heads/main'"
  expect(build.if).toBe(`${isMain} && inputs.tested == ''`)
  expect(build.permissions ?? workflow.permissions).toEqual({
    contents: 'read',
  })
  expect(build.environment).toBeUndefined()
  expect(sign.needs).toBe('build')
  expect(sign.if).toBeUndefined()
  expect(sign.environment).toBe('test-app')
  expect(sign.permissions).toEqual({ contents: 'read' })
  const actions = sign.steps?.flatMap((step) => step.uses ?? [])
  expect(actions).toEqual([
    expect.stringMatching(/^actions\/download-artifact@[a-f0-9]{40}$/),
    expect.stringMatching(/^actions\/upload-artifact@[a-f0-9]{40}$/),
  ])

  // This job can change the release, so it gets no key and runs no code of the packages.
  expect(publish.if).toBe(`${isMain} && inputs.tested != ''`)
  expect(publish.environment).toBeUndefined()
  expect(publish.permissions).toEqual({ actions: 'read', contents: 'write' })
  expect(publish.steps?.flatMap((step) => step.uses ?? [])).toEqual([])
  expect(JSON.stringify(publish)).not.toContain('secrets.')
})
