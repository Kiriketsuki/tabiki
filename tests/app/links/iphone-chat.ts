import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { APP, PHONE, simctl } from '../iphone-phone'

const chat = 'test.tabiki.chat'

/**
 * The simulator can ask for confirmation the first time simctl itself opens a URL.
 * Use a real call from a second app. No command line ever holds the link.
 */
export function installChat(root: string) {
  const app = join(root, 'Chat.app')
  mkdirSync(app)
  const info = join(app, 'Info.plist')
  writeFileSync(
    info,
    JSON.stringify({
      CFBundleName: 'Chat',
      CFBundleExecutable: 'Chat',
      CFBundleIdentifier: chat,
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
    'tests/app/links/Chat.swift',
    '-o',
    join(app, 'Chat'),
  ])
  simctl('install', PHONE, app)
  // Answer the first Open question for this pair of test apps on the
  // disposable phone. This gives no permission for a real web address.
  const approval = [
    'com.apple.launchservices.schemeapproval',
    chat + '-->tabiki-check',
  ]
  simctl('spawn', PHONE, 'defaults', 'write', ...approval, '-string', APP)
  const inbox = join(
    simctl('get_app_container', PHONE, chat, 'data').trim(),
    'tmp',
  )
  mkdirSync(inbox, { recursive: true })
  const message = join(inbox, 'trip')
  const opened = join(inbox, 'opened')
  return {
    async tap(url: string) {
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
    },
    opened: () => existsSync(opened),
    failed: () => existsSync(join(inbox, 'failed')),
    remove() {
      execFileSync(
        'xcrun',
        ['simctl', 'spawn', PHONE, 'defaults', 'delete', ...approval],
        {
          stdio: 'pipe',
          timeout: 180_000,
        },
      )
      execFileSync('xcrun', ['simctl', 'uninstall', PHONE, chat], {
        stdio: 'pipe',
        timeout: 180_000,
      })
    },
  }
}
