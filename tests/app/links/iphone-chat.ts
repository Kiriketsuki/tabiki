import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { APP, PHONE, simctl } from '../iphone-phone'
import { controlWords } from './iphone-log'

const chat = 'test.tabiki.chat'
const control = 'test.tabiki.control'

function install(root: string, name: 'Chat' | 'Control', id: string) {
  const app = join(root, name + '.app')
  mkdirSync(app)
  const info = join(app, 'Info.plist')
  writeFileSync(
    info,
    JSON.stringify({
      CFBundleName: name,
      CFBundleExecutable: name,
      CFBundleIdentifier: id,
      CFBundleURLTypes:
        name === 'Control'
          ? [
              {
                CFBundleURLSchemes: ['tabiki-control'],
                CFBundleURLName: id,
              },
            ]
          : undefined,
      CFBundlePackageType: 'APPL',
      CFBundleShortVersionString: '1.0',
      CFBundleVersion: '1',
      CFBundleSupportedPlatforms: ['iPhoneSimulator'],
      UIDeviceFamily: [1],
      UILaunchScreen: {},
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: false,
      },
    }),
  )
  execFileSync('plutil', ['-convert', 'binary1', info])
  const sdk = ['--sdk', 'iphonesimulator']
  const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
  execFileSync('xcrun', [
    ...sdk,
    'swiftc',
    '-parse-as-library',
    '-sdk',
    execFileSync('xcrun', [...sdk, '--show-sdk-path'])
      .toString()
      .trim(),
    '-target',
    arch + '-apple-ios16.0-simulator',
    'tests/app/links/' + name + '.swift',
    '-o',
    join(app, name),
  ])
  simctl('install', PHONE, app)
  const inbox = join(
    simctl('get_app_container', PHONE, id, 'data').trim(),
    'tmp',
  )
  mkdirSync(inbox, { recursive: true })
  return inbox
}

/**
 * The simulator can ask for confirmation the first time simctl itself opens a URL.
 * Use a real call from a second app. No command line ever holds the link.
 */
export function installChat(root: string) {
  const inbox = install(root, 'Chat', chat)
  const received = join(install(root, 'Control', control), 'received')
  // Answer the first Open question for this pair of test apps on the
  // disposable phone. This gives no permission for a real web address.
  const domain = 'com.apple.launchservices.schemeapproval'
  const approvals = new Map([
    ['tabiki-check', APP],
    ['tabiki-control', control],
  ])
  for (const [scheme, id] of approvals)
    simctl(
      'spawn',
      PHONE,
      'defaults',
      'write',
      domain,
      chat + '-->' + scheme,
      '-string',
      id,
    )
  const message = join(inbox, 'trip')
  const opened = join(inbox, 'opened')
  const failed = () => existsSync(join(inbox, 'failed'))
  async function tap(url: string) {
    rmSync(opened, { force: true })
    writeFileSync(message, url.replace(/^https:/, 'tabiki-check:'), {
      mode: 0o600,
    })
    execFileSync(
      'xcrun',
      ['simctl', 'launch', '--terminate-running-process', PHONE, chat],
      { stdio: 'pipe', timeout: 180_000 },
    )
    const end = Date.now() + 90_000
    while (existsSync(message)) {
      if (Date.now() > end) throw new Error()
      await wait(200)
    }
  }
  return {
    tap,
    async checkControl() {
      await tap('tabiki-control://example.invalid/s#' + controlWords.link)
      const end = Date.now() + 90_000
      while (!existsSync(received)) {
        if (failed() || Date.now() > end) throw new Error()
        await wait(200)
      }
      console.log('The control app received the harmless marker.')
    },
    opened: () => existsSync(opened),
    failed,
    remove() {
      for (const scheme of approvals.keys())
        execFileSync(
          'xcrun',
          [
            'simctl',
            'spawn',
            PHONE,
            'defaults',
            'delete',
            domain,
            chat + '-->' + scheme,
          ],
          {
            stdio: 'pipe',
            timeout: 180_000,
          },
        )
      for (const id of [chat, control])
        execFileSync('xcrun', ['simctl', 'uninstall', PHONE, id], {
          stdio: 'pipe',
          timeout: 180_000,
        })
    },
  }
}
