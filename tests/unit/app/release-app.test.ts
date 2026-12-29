// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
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
  steps?: {
    id?: string
    if?: string
    run?: string
    uses?: string
    env?: Record<string, string>
    with?: Record<string, unknown>
  }[]
  outputs?: Record<string, string>
  with?: Record<string, unknown>
  needs?: string | string[]
  strategy?: { matrix: { part: string } }
}

function workflow(name: string) {
  const source = readFileSync(`.github/workflows/${name}.yml`, 'utf8')
  expect(source).not.toContain('secrets:')
  expect(source).not.toContain('test-app.yml')
  const file = parse(source) as {
    name: string
    on: Record<string, unknown>
    concurrency: { group: string }
    permissions: Record<string, string>
    jobs: Record<string, Job>
  }
  expect(file.permissions).toEqual({ contents: 'read' })
  for (const [id, job] of Object.entries(file.jobs)) {
    if (name === 'release-app' && id === 'sign-android') continue
    expect(JSON.stringify(job)).not.toContain('secrets.')
  }
  return file
}

it('runs on a release tag or by hand, never on a branch push', () => {
  expect(workflow('release-app').on).toEqual({
    push: { tags: ['v[0-9]+.[0-9]+.[0-9]+'] },
    workflow_dispatch: null,
  })
})

it('keeps a separate phone or archive run from cancelling a release on the same tag', () => {
  const release = workflow('release-app')
  const groups = [release.concurrency.group]
  for (const name of ['play-bundle', 'iphone-archive', 'iphone-app']) {
    const file = workflow(name)
    // GitHub gives a called workflow the name of its caller.
    for (const caller of [file.name, release.name]) {
      groups.push(
        file.concurrency.group.replace('${{ github.workflow }}', caller),
      )
    }
  }
  expect(new Set(groups.map((group) => group.toLowerCase())).size).toBe(7)
})

it('signs only the checked bundle from this tag in a separate job', () => {
  const { jobs } = workflow('release-app')
  expect(jobs.next.outputs?.sha256).toBe('${{ steps.report.outputs.sha256 }}')
  const gate = jobs.version.steps?.find((step) => step.id === 'check')
  // Every tag needs the same check, even before the owner enables signing.
  expect(gate?.env).not.toHaveProperty('UPLOAD_READY')
  expect(gate?.run).not.toContain('UPLOAD_READY')
  expect(gate?.run).toContain('if [[ "$GITHUB_REF_TYPE" == tag ]]; then')
  expect(gate?.run).toContain(
    'git merge-base --is-ancestor "$GITHUB_SHA" origin/main',
  )
  const sign = jobs['sign-android']
  expect(sign).toMatchObject({
    if: "github.event_name == 'push' && github.ref_type == 'tag' && vars.PLAY_UPLOAD_SHA256 != '' && needs.next.outputs.sha256 != ''",
    needs: 'next',
    environment: 'play-upload',
  })
  expect(sign).toHaveProperty('permissions', {})
  const steps = sign.steps ?? []
  expect(steps.map((step) => step.uses?.split('@')[0] ?? step.id)).toEqual([
    'actions/download-artifact',
    'check',
    'sign',
    'actions/upload-artifact',
    'link',
  ])
  expect(steps[0].with).toEqual({
    name: 'tabiki-unsigned-android',
    path: 'input',
  })
  expect(steps[1].env?.BUNDLE_SHA256).toBe('${{ needs.next.outputs.sha256 }}')
  expect(steps[2].env).toEqual({
    CERTIFICATE: '${{ vars.PLAY_UPLOAD_SHA256 }}',
    KEY_FILE: '${{ secrets.PLAY_UPLOAD_KEYSTORE }}',
    KEY_PASSWORD: '${{ secrets.PLAY_UPLOAD_PASSWORD }}',
  })
  expect(steps[3].with).toEqual({
    path: 'tabiki-upload.aab',
    archive: false,
    'if-no-files-found': 'error',
    'retention-days': 14,
  })
  const outside = steps.filter((step) => step.id !== 'sign')
  expect(JSON.stringify(outside)).not.toContain('secrets.')
  expect(JSON.stringify(sign)).not.toMatch(
    /checkout|npm |gradlew|npx |test-app|gh release/,
  )
})

// Exercise the two shell steps on a text file in a JAR. No Android app or
// GitHub secret takes part. The test certificate lasts only one day.
it.skipIf(process.platform !== 'linux')(
  'refuses a changed file and a wrong certificate before signing',
  () => {
    const steps = workflow('release-app').jobs['sign-android'].steps ?? []
    const check = steps.find((step) => step.id === 'check')?.run
    const sign = steps.find((step) => step.id === 'sign')?.run
    if (!check || !sign) throw new Error('Missing Play signing steps.')
    const folder = mkdtempSync(join(tmpdir(), 'sign-test-'))
    const env = {
      PATH: process.env.PATH,
      RUNNER_TEMP: folder,
      KEY_PASSWORD: randomUUID(),
    }
    const run = (script: string, values: Record<string, string>) =>
      spawnSync('bash', ['-ec', script], {
        cwd: folder,
        env: { ...env, ...values },
      }).status
    const sha = (bytes: Buffer) =>
      createHash('sha256').update(bytes).digest('hex')
    const file = join(folder, 'input', 'tabiki.aab')
    const signed = join(folder, 'tabiki-upload.aab')
    const temporary = join(folder, 'upload.p12')
    try {
      mkdirSync(join(folder, 'input'))
      writeFileSync(join(folder, 'sample.txt'), 'A test file')
      execFileSync('jar', ['cf', file, 'sample.txt'], { cwd: folder, env })
      const bundle = { BUNDLE_SHA256: sha(readFileSync(file)) }
      expect(run(check, bundle)).toBe(0)
      expect(run(check, { BUNDLE_SHA256: '0'.repeat(64) })).not.toBe(0)
      const store = [
        '-keystore',
        'sample.p12',
        '-storepass:env',
        'KEY_PASSWORD',
        '-alias',
        'upload',
      ]
      execFileSync(
        'keytool',
        [
          '-genkeypair',
          ...store,
          '-dname',
          'CN=Test only',
          '-keyalg',
          'RSA',
          '-validity',
          '1',
        ],
        { cwd: folder, env, stdio: 'pipe' },
      )
      const values = {
        KEY_FILE: readFileSync(join(folder, 'sample.p12')).toString('base64'),
        CERTIFICATE: sha(
          execFileSync('keytool', ['-exportcert', ...store], {
            cwd: folder,
            env,
          }),
        ),
      }
      expect(run(sign, { ...values, KEY_FILE: '' })).not.toBe(0)
      expect(run(sign, { ...values, CERTIFICATE: '0'.repeat(64) })).not.toBe(0)
      expect(existsSync(signed)).toBe(false)
      expect(existsSync(temporary)).toBe(false)
      expect(run(sign, values)).toBe(0)
      expect(existsSync(temporary)).toBe(false)
      expect(sha(readFileSync(file))).toBe(bundle.BUNDLE_SHA256)
      const verify =
        'jarsigner -verify -strict -keystore sample.p12 -storepass:env KEY_PASSWORD tabiki-upload.aab upload'
      expect(run(verify, {})).toBe(0)
      writeFileSync(join(folder, 'sample.txt'), 'Changed')
      execFileSync('jar', ['uf', signed, 'sample.txt'], { cwd: folder, env })
      expect(run(verify, {})).not.toBe(0)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  },
  30000,
)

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
    const output = join(folder, 'outputs')
    const run = (
      passed: boolean,
      event = 'workflow_dispatch',
      ready = false,
    ) => {
      writeFileSync(summary, '')
      writeFileSync(output, '')
      const result = spawnSync('bash', ['-ec', script], {
        cwd: folder,
        env: {
          PATH: process.env.PATH,
          GITHUB_STEP_SUMMARY: summary,
          GITHUB_OUTPUT: output,
          GITHUB_EVENT_NAME: event,
          UPLOAD_READY: String(ready),
          PASSED: String(passed),
        },
      })
      const text = readFileSync(summary, 'utf8')
      expect(result.stdout.toString()).toBe(text)
      return {
        status: result.status,
        text,
        output: readFileSync(output, 'utf8'),
      }
    }
    try {
      mkdirSync(store)
      writeFileSync(join(store, 'tabiki.aab'), 'Android')
      expect(run(true).status).toBe(1)
      writeFileSync(join(store, 'Tabiki.xcarchive.zip'), 'iPhone')
      const failure = run(false)
      expect(failure.status).toBe(1)
      expect(failure.text).toContain('Do not sign')
      expect(failure.output).toBe('')
      expect(failure.text).not.toContain('tabiki.aab')
      const success = run(true)
      expect(success.status).toBe(0)
      expect(success.text).toContain('Run by hand')
      expect(success.text).toContain('Android signing skipped')
      expect(run(true, 'push').text).toContain('Android signing skipped')
      expect(run(true, 'workflow_dispatch', true).text).toContain(
        'Android signing skipped',
      )
      const tag = run(true, 'push', true)
      expect(tag.text).toContain('play-upload')
      const digest = tag.text.match(/([a-f0-9]{64}) [ *]tabiki\.aab/)?.[1]
      expect(digest).toBeDefined()
      expect(tag.output.trim()).toBe(`sha256=${digest}`)
      expect(success.text).toMatch(/[a-f0-9]{64} [ *]tabiki\.aab/)
      expect(success.text).toMatch(/[a-f0-9]{64} [ *]Tabiki\.xcarchive\.zip/)
      expect(success.text).toContain('owner must approve')
      expect(success.text).toContain('log and crash report on a signed iPhone')
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  },
)
