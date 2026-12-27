import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { WebDriver } from './webdriver.ts'

const phone = process.argv[2]
const udid = process.env['UDID'] ?? ''
const out = 'phone-check'
mkdirSync(out, { recursive: true })
const sh = (cmd: string, ...args: string[]) =>
  execFileSync(cmd, args, { maxBuffer: 1 << 28 })

const shot = (name: string) => {
  const file = `${out}/${name}.png`
  if (phone === 'android')
    writeFileSync(file, sh('adb', 'exec-out', 'screencap', '-p'))
  else sh('xcrun', 'simctl', 'io', udid, 'screenshot', file)
}

const driver =
  phone === 'android'
    ? spawn('geckodriver', ['--port', '4444', '-v'], { stdio: 'inherit' })
    : spawn('safaridriver', ['-p', '4444', '--diagnose'], { stdio: 'inherit' })
await wait(3000)
try {
  const page = await WebDriver.start(
    'http://127.0.0.1:4444',
    phone === 'android'
      ? {
          browserName: 'firefox',
          'moz:firefoxOptions': { androidPackage: 'org.mozilla.firefox' },
        }
      : {
          browserName: 'safari',
          platformName: 'iOS',
          'safari:useSimulator': true,
          'safari:deviceUDID': udid,
        },
  )
  console.log(JSON.stringify(page.capabilities, null, 1))
  shot('0-start')
  await page.open(process.env['SITE'] ?? '')
  await wait(8000)
  shot('1-open')
  console.log(
    await page.run(`
      const probe = document.createElement('div')
      probe.style.cssText = 'position:fixed;padding-bottom:env(safe-area-inset-bottom);padding-top:env(safe-area-inset-top)'
      document.body.append(probe)
      const s = getComputedStyle(probe)
      const gl = document.createElement('canvas').getContext('webgl2')
      const r = { bottom: s.paddingBottom, top: s.paddingTop, w: innerWidth, h: innerHeight, dpr: devicePixelRatio,
        screen: [screen.width, screen.height], ua: navigator.userAgent, driver: navigator.webdriver, sw: 'serviceWorker' in navigator,
        gl: gl && gl.getParameter(gl.RENDERER), tabs: document.querySelector('.tab-bar')?.getBoundingClientRect().height,
        dark: matchMedia('(prefers-color-scheme: dark)').matches, text: document.body.innerText.slice(0, 300) }
      probe.remove()
      return Promise.all([navigator.serviceWorker?.getRegistrations().then(x => x.length).catch(String), navigator.storage?.estimate().catch(String),
        navigator.storage?.getDirectory?.().then(() => 'opfs').catch(String)])
        .then(x => JSON.stringify({ ...r, x }, null, 1))`),
  )
  await page.end()
} catch (error) {
  console.error(error)
  shot('9-fault')
  process.exitCode = 1
} finally {
  driver.kill()
}
