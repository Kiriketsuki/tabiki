/** Read only the made-up trip on the fresh emulator. */
import { mkdirSync, writeFileSync } from 'node:fs'
import {
  adb,
  connect,
  expect,
  ignoreClosedConnections,
  openApp,
} from './android-phone'
import { zipSample } from '../helpers/real-database'
import { twoCodes } from '../helpers/import-values'

ignoreClosedConnections()
const phone = await connect()
const out = 'app-check/access'
mkdirSync(out, { recursive: true })
const ordinary = adb('settings', 'get', 'system', 'font_scale').trim()
const density = Number(adb('wm', 'density').match(/\d+/g)?.at(-1))
if (!density) throw new Error('The emulator has no density.')
const px = (n: number) => Math.round((n * density) / 160)
try {
  adb('settings', 'put', 'system', 'font_scale', '2.0')
  adb('wm', 'size', px(320) + 'x' + px(568))
  const page = await openApp(phone)
  page.setDefaultTimeout(30000)
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  const absent: string[] = []
  async function record(name: string) {
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      )
    })
    const state = await page.evaluate(() => {
      const target = document.activeElement as HTMLElement
      const [active, ...bar] = [
        target,
        ...document.querySelectorAll(
          '.paper-bar > a,.paper-bar > button,.paper-bar .radial-fab > button',
        ),
      ].map((el) => {
        const b = el.getBoundingClientRect()
        const x = b.left + b.width / 2
        return {
          top: b.top,
          bottom: b.bottom,
          middle: el.contains(document.elementFromPoint(x, b.y + b.height / 2)),
          head: el.contains(document.elementFromPoint(x, b.top + 1)),
          foot: el.contains(document.elementFromPoint(x, b.bottom - 1)),
        }
      })
      return {
        width: innerWidth,
        height: innerHeight,
        size: getComputedStyle(document.querySelector('main')!).fontSize,
        focus: target.tagName,
        active,
        label:
          target.getAttribute('aria-label') ?? target.innerText?.slice(0, 32),
        bar,
        wide:
          document.querySelector('main')!.scrollWidth -
          document.querySelector('main')!.clientWidth,
      }
    })
    const file = '/sdcard/tabiki-sample-' + name + '.xml'
    let tree = ''
    for (let tries = 0; tries < 4; tries++) {
      try {
        adb('uiautomator', 'dump', file)
        tree = adb('cat', file)
        if (
          tree.includes('android.webkit.WebView') &&
          (tree.match(/<node /g)?.length ?? 0) > 12
        )
          break
      } catch {
        /* A rotating display can be busy. */
      }
      await page.waitForTimeout(750)
    }
    writeFileSync(out + '/' + name + '.xml', tree)
    writeFileSync(out + '/' + name + '.json', JSON.stringify(state, null, 2))
    await phone.screenshot({ path: out + '/' + name + '.png' })
    console.log(
      'Found',
      name,
      tree.length,
      state.width,
      state.height,
      state.size,
      state.active.middle,
    )
    if (!tree.includes('android.webkit.WebView')) absent.push(name)
  }

  await button('Add. New trip or import').click()
  await button('Import a trip').click()
  await page.waitForURL(/\/import/)
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample(twoCodes),
  })
  await expect(button('Import')).toBeEnabled()
  const warning = page.getByRole('button', { name: /^1 thing to check/ })
  await warning.press('Enter')
  const detail = page.getByRole('listitem').filter({ hasText: 'line 28' })
  await expect(detail).toContainText(
    'Tabiki will skip the price of a booking on line 28.',
  )
  await record('skipped-value')
  await detail.evaluate((el) =>
    el.scrollIntoView({ block: 'start', behavior: 'instant' }),
  )
  await record('skipped-line')
  await button('Import').click()
  await page.waitForURL(/\/trips\/portugal-sample$/)
  await expect(button('Open all days')).toBeVisible()
  await link('Settings').click()
  const keep = button('Keep my trips')
  const opener = button('Delete all trips')
  // Only the first question can open. The only reply in this test is Keep.
  await expect(keep).toHaveCount(0)
  await expect(opener).toHaveCount(1)
  await opener.press('Enter')
  await expect(keep).toBeFocused()
  await record('delete-all')
  await keep.press('Enter')
  await expect(keep).toHaveCount(0)
  await expect(opener).toBeFocused()
  const licences = link('Open source licences')
  await licences.press('Enter')
  const back = button('Back to Settings')
  const parts = page.locator('.licences summary')
  await expect(parts.first()).toBeVisible()
  await expect(back).toBeFocused()
  await record('licences')
  const search = page.getByLabel('Find a part or licence')
  await search.fill('no part has this exact sample name')
  await expect(page.getByText('No part matches your search.')).toBeVisible()
  await search.evaluate((el) => (el as HTMLElement).blur())
  await record('licence-none')
  await search.fill('')
  await search.evaluate((el) => (el as HTMLElement).blur())
  await expect(parts.first()).toBeVisible()
  const longest = await parts.evaluateAll((list) => {
    const names = list.map(
      (el) =>
        el.querySelector('span')?.firstChild?.textContent?.trim().length ?? 0,
    )
    return names.indexOf(Math.max(...names))
  })
  const part = parts.nth(longest)
  await part.press('Enter')
  await expect(page.locator('.licences__terms')).toBeVisible()
  await record('licence')
  adb('wm', 'user-rotation', 'lock', '1')
  await page.waitForTimeout(1600)
  await record('licence-side')
  adb('wm', 'user-rotation', 'lock', '0')
  await page.waitForTimeout(1600)
  await back.press('Enter')
  await expect(licences).toBeFocused()
  await record('licences-back')
  await link('Trips').click()
  await expect(page.locator('.field-journal__row').first()).toContainText(
    'Portugal Sample',
  )
  expect(absent).toEqual([])
} finally {
  adb('wm', 'user-rotation', 'free')
  adb('wm', 'size', 'reset')
  adb('settings', 'put', 'system', 'font_scale', ordinary || '1.0')
  await phone.close()
}
