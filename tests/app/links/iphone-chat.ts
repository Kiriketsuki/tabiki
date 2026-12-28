import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { APP, PHONE, simctl } from '../iphone-phone'
import { testSignal } from './iphone-log'

// Keep reading the debug streams while the simulator opens an app.
export const onPhone = (...args: string[]) =>
  promisify(execFile)('xcrun', ['simctl', ...args], {
    timeout: 180_000,
    maxBuffer: 8_000_000,
  })

const chat = 'test.tabiki.chat'

/**
 * The simulator can ask for confirmation the first time simctl itself opens a URL.
 * Use a real call from a second app. No command line ever holds the link.
 */
export function installChat(root: string, home: string) {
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
  const privateFile = join(home, 'tmp', 'test-link')
  mkdirSync(join(home, 'tmp'), { recursive: true })
  let taps = 0
  return {
    count: () => taps,
    async tap(address: string) {
      const number = ++taps
      const marker = testSignal(number)
      // The address stays in Tabiki's private test container. The chat
      // can only open the numbered marker. The app compares the whole of it.
      writeFileSync(privateFile, JSON.stringify({ number, marker, address }), {
        mode: 0o600,
        flag: 'wx',
      })
      rmSync(opened, { force: true })
      writeFileSync(message, marker, { mode: 0o600 })
      await onPhone('launch', '--terminate-running-process', PHONE, chat)
      const end = Date.now() + 90_000
      while (existsSync(message) || existsSync(privateFile)) {
        if (Date.now() > end || existsSync(join(inbox, 'failed')))
          throw new Error()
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
