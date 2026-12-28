// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface Package {
  version: string
  resolved: string
  integrity: string
}

it('takes each npm package from a fixed archive with a checksum', () => {
  const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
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
})

interface Step {
  uses?: string
  with?: Record<string, unknown>
}

interface Job {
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
          if (!uses || uses.startsWith('./')) continue
          expect(uses).toMatch(/@[a-f0-9]{40}$/)
          if (uses.startsWith('actions/checkout@')) {
            expect(inputs?.['persist-credentials'], name).toBe(false)
          }
        }
      }
    })
  }
})

it('gives only the sign job access to the test app environment', () => {
  const jobs = workflows.flatMap(({ file, workflow }) =>
    Object.entries(workflow.jobs).flatMap(([job, { environment }]) => {
      const name =
        typeof environment === 'string' ? environment : environment?.name
      return name === 'test-app' ? [`${file}/${job}`] : []
    }),
  )
  expect(jobs).toEqual(['test-app.yml/sign'])
})

it('signs the test app in a separate job after a manual build on main', () => {
  const workflow = read('test-app.yml')
  const { build, sign } = workflow.jobs
  expect(events(workflow)).toEqual(['workflow_dispatch'])
  expect(build.if).toBe("github.ref == 'refs/heads/main'")
  expect(build.permissions ?? workflow.permissions).toEqual({ contents: 'read' })
  expect(build.environment).toBeUndefined()
  expect(sign.needs).toBe('build')
  expect(sign.if).toBeUndefined()
  expect(sign.environment).toBe('test-app')
  expect(sign.permissions).toEqual({ contents: 'write' })
  const actions = sign.steps?.flatMap((step) => step.uses ?? [])
  expect(actions).toEqual([
    expect.stringMatching(/^actions\/download-artifact@[a-f0-9]{40}$/),
  ])
})
