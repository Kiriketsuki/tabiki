// @vitest-environment node
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, matchesGlob, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const play = Array<string>(32).fill('AB').join(':')
const certificates = [
  play,
  play.replaceAll('AB', 'CD'),
  play.replaceAll('AB', 'EF'),
]
const ready = {
  PUBLISH_APP_LINKS: 'true',
  PLAY_APP_SHA256: certificates.join(', '),
}
const script = resolve('scripts/app-links.mjs')
let root: string
let files: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tabiki-hosting-'))
  files = join(root, 'dist', '.well-known')
  mkdirSync(join(root, 'dist'))
  copyFileSync('firebase.json', join(root, 'firebase.json'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const run = (env: Record<string, string>) =>
  execFileSync(process.execPath, [script], { cwd: root, env, stdio: 'pipe' })

const read = (name: string): unknown =>
  JSON.parse(readFileSync(join(files, name), 'utf8'))

describe('The files for the two Tabiki sites', () => {
  it('changes nothing until the owner turns it on', () => {
    run({})
    expect(readdirSync(join(root, 'dist'))).toEqual([])
    expect(readFileSync(join(root, 'firebase.json'))).toEqual(
      readFileSync('firebase.json'),
    )
  })

  it('keeps Apple off until its separate approval and uses the signed test APK', () => {
    run({ ...ready, APPLE_APP_ID_PREFIX: 'AB12CD34EF' })
    expect(readdirSync(files)).toEqual(['assetlinks.json'])
    expect(read('assetlinks.json')).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'app.tabiki.test',
          sha256_cert_fingerprints: [
            'DC:7E:C7:36:68:4B:3D:8E:7B:D5:D4:49:D1:C2:79:5C:DB:8F:2E:7F:B5:D5:BB:88:C8:9E:09:C7:78:87:29:27',
          ],
        },
      },
      expect.objectContaining({
        target: expect.objectContaining({ package_name: 'app.tabiki' }),
      }),
    ])
  })

  it('adds the store certificates and restricts the Apple file to the share page', () => {
    run({
      ...ready,
      PUBLISH_APPLE_LINKS: 'true',
      APPLE_APP_ID_PREFIX: 'AB12CD34EF',
    })
    expect(read('assetlinks.json')).toEqual([
      expect.objectContaining({
        target: expect.objectContaining({ package_name: 'app.tabiki.test' }),
      }),
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'app.tabiki',
          sha256_cert_fingerprints: certificates,
        },
      },
    ])
    expect(read('apple-app-site-association')).toEqual({
      applinks: {
        details: [
          {
            appIDs: ['AB12CD34EF.app.tabiki', 'AB12CD34EF.app.tabiki.test'],
            components: [{ '/': '/s' }, { '/': '/s/' }],
          },
        ],
      },
    })
    const { hosting } = JSON.parse(
      readFileSync(join(root, 'firebase.json'), 'utf8'),
    ) as {
      hosting: { appAssociation: string; ignore: string[]; headers: unknown[] }
    }
    expect(hosting.appAssociation).toBe('NONE')
    for (const name of readdirSync(files)) {
      const path = '.well-known/' + name
      expect(hosting.ignore.some((rule) => matchesGlob(path, rule))).toBe(false)
      expect(hosting.headers).toContainEqual({
        source: '/' + path,
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      })
    }
    for (const file of ['.env', 'nested/.env', '.git/config']) {
      expect(hosting.ignore.some((rule) => matchesGlob(file, rule))).toBe(true)
    }
  })

  it('keeps all three Play fingerprints apart from the test certificate', () => {
    run({
      PUBLISH_APP_LINKS: 'true',
      PLAY_APP_SHA256: certificates.join(', ').toLowerCase(),
    })
    const [test, store] = read('assetlinks.json') as {
      target: { package_name: string; sha256_cert_fingerprints: string[] }
    }[]
    expect(test.target.package_name).toBe('app.tabiki.test')
    expect(test.target.sha256_cert_fingerprints).toHaveLength(1)
    expect(store.target.package_name).toBe('app.tabiki')
    expect(store.target.sha256_cert_fingerprints).toEqual(certificates)
  })

  it('requires all three store certificates before it prepares the files', () => {
    for (const bad of [
      '',
      play,
      certificates.slice(0, 2).join(','),
      play + ',AB:CD,' + play,
      play + ',' + play + ',' + certificates[1],
      certificates.join(',') + ',',
    ]) {
      expect(() => run({ ...ready, PLAY_APP_SHA256: bad })).toThrow()
      expect(readdirSync(join(root, 'dist'))).toEqual([])
    }
  })

  it('requires an Apple prefix when the owner enables Universal Links', () => {
    for (const prefix of ['', 'unknown']) {
      expect(() =>
        run({
          ...ready,
          PUBLISH_APPLE_LINKS: 'true',
          APPLE_APP_ID_PREFIX: prefix,
        }),
      ).toThrow()
      expect(readdirSync(join(root, 'dist'))).toEqual([])
    }
  })
})
