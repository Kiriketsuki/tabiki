import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { expect, test } from '@playwright/test'

const folder = 'scripts/phone-icons'
const kinds = ['store', 'test']
const draw = (kind: string) =>
  readFileSync(`pictures/${folder}/${kind}.png`).toString('base64')

test('the copy step switches both phone icons and restores the default', ({
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The copy runs in Node.')
  const cwd = test.info().outputPath('copy')
  const path = (file: string) => resolve(cwd, file)
  cpSync(folder, path(folder), { recursive: true })
  cpSync('firebase.json', path('firebase.json'))
  const notices = 'build/licences/web.json'
  if (existsSync(notices)) cpSync(notices, path(notices))
  for (const [platform, pages, icon] of [
    [
      'android',
      'android/app/src/main/assets/public',
      'android/app/src/main/res/drawable/ic_app.xml',
    ],
    [
      'ios',
      'ios/App/App/public',
      'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    ],
  ]) {
    mkdirSync(dirname(path(icon)), { recursive: true })
    for (const kind of ['store', 'test', 'store', undefined]) {
      cpSync('dist/index.html', path(pages + '/index.html'))
      execFileSync(process.execPath, [resolve('scripts/shell-pages.mjs')], {
        cwd,
        env: { CAPACITOR_PLATFORM_NAME: platform, TABIKI_APP: kind },
      })
      const source = `${folder}/${kind ?? 'test'}${extname(icon)}`
      expect(readFileSync(path(icon)).equals(readFileSync(source))).toBe(true)
    }
  }
})

test('Tabiki and Tabiki Test have different tickets on both phones', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The drawing tool uses Chromium.')
  execFileSync(process.execPath, ['scripts/app-icon.mjs', '--pictures'])

  // The Android mask shows 72 of 108 units, or 448 of the 672 drawing units.
  const pair = (mask: string) =>
    kinds
      .map(
        (kind) => `<section><div class="${mask}">
          <img src="data:image/png;base64,${draw(kind)}">
        </div>${kind === 'store' ? 'Tabiki' : 'Tabiki Test'}</section>`,
      )
      .join('')
  await page.setViewportSize({ width: 1236, height: 292 })
  await page.setContent(`<style>
    body { margin: 0; display: flex; background: #f8f3e4; color: #172f36;
      text-align: center; font: 18px system-ui }
    article { width: 33.33%; margin: 28px 0 }
    article + article { border-left: 1px solid #c8ccb9 }
    header { margin-bottom: 25px; font-weight: bold; font-size: 21px }
    section { display: inline-block; margin: 0 18px }
    div { width: 144px; height: 144px; margin: 0 auto 14px; overflow: hidden }
    img { width: 100%; display: block }
    .round { border-radius: 50% }
    .round img, .square img { transform: scale(${512 / 448}) }
    .iphone { border-radius: 22.4% }
  </style>
  <article><header>Android · round</header>${pair('round')}</article>
  <article><header>Android · square</header>${pair('square')}</article>
  <article><header>iPhone</header>${pair('iphone')}</article>`)
  await page.screenshot({ path: 'pictures/phone-icons.png' })

  for (const [index, kind] of kinds.entries()) {
    const colour = index === 0 ? '#17634e' : '#142329'
    const file = `pictures/${folder}/${kind}`
    expect(readFileSync(`${file}.xml`, 'utf8')).toContain(
      `android:fillColor="${colour}"`,
    )
    const picture = page.locator('.iphone img').nth(index)
    const saved = readFileSync(`${folder}/${kind}.png`).toString('base64')
    const grounds = await picture.evaluate(async (img, data) => {
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')!
      const icon = new Image()
      icon.src = 'data:image/png;base64,' + data
      await icon.decode()
      return [img as HTMLImageElement, icon].map((image) => {
        context.clearRect(0, 0, 1, 1)
        context.drawImage(image, 0, 0)
        return [...context.getImageData(0, 0, 1, 1).data]
      })
    }, saved)
    for (const ground of grounds)
      expect(ground).toEqual([...Buffer.from(colour.slice(1), 'hex'), 255])
  }
  expect(draw('store')).not.toBe(draw('test'))
})
