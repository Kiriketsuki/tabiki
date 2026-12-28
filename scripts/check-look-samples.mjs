import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, firefox } from 'playwright'

const [folder, study] = process.argv
  .slice(2)
  .filter((arg) => !['--review', '--measure-only'].includes(arg))
const output = resolve(folder || join(tmpdir(), 'tabiki-look'))
const base = study
  ? pathToFileURL(resolve(study, 'samples.html'))
  : new URL('../docs/look/samples.html', import.meta.url)
const sizes = [
  [320, 568],
  [360, 640],
  [390, 664],
  [412, 915],
  [565, 1030],
  [1280, 800],
]
const views = ['atlas', 'folded', 'strip', 'today', 'stop']
const review = process.argv.includes('--review')
const pictures = !process.argv.includes('--measure-only')
const states = [
  'empty',
  'no-places',
  'long',
  'ja',
  'th',
  'ar',
  'offline',
  'error',
  'update',
  'test',
  'search',
  'search-error',
  'search-offline',
]
const grid = `html::after{
  --tracks:4;
  content:"";position:fixed;inset:0 16px;pointer-events:none;z-index:999;
  background:
   repeating-linear-gradient(0deg,transparent 0 3px,rgb(0 194 190 / .24) 3px 4px) top left/4px 4px,
   repeating-linear-gradient(to bottom,transparent 0 2px,rgb(222 72 118 / .26) 2px 3px,transparent 3px 4px),
   linear-gradient(to right,rgb(0 157 196 / .32) 1px,transparent 1px calc(100% - 9px),rgb(0 157 196 / .32) calc(100% - 9px) calc(100% - 8px),transparent calc(100% - 8px)) top left/calc((100% + 8px)/var(--tracks)) 100%
}
@media(min-width:960px){html::after{--tracks:12}}`
const report = {}
const failures = []
let worstRatio = Infinity

await mkdir(output, { recursive: true })
async function checkBrowser(engine) {
  const browser = await engine.launch({ headless: true })
  const timeout = setTimeout(() => {
    console.error('The sample check took over three minutes.')
    void browser.close()
  }, 180000)
  try {
    const page = await browser.newPage({
      offline: true,
      reducedMotion: 'reduce',
      deviceScaleFactor: 1,
    })
    page.setDefaultTimeout(6000)
    page.on('pageerror', (error) => failures.push(error.message))
    page.on('requestfailed', (request) => failures.push(request.url()))
    async function check(view, edition, extra = {}, action = '') {
      const url = new URL(base)
      url.search = new URLSearchParams({ view, edition, ...extra }).toString()
      const { width } = page.viewportSize()
      const id = [
        engine === firefox ? 'firefox' : '',
        view,
        width,
        edition,
        ...Object.values(extra),
        action,
      ]
        .filter(Boolean)
        .join('-')
      await page.goto(url.href)
      if (action === 'open') await page.locator('#toggle').click()
      if (action === 'bookings' || action === 'budget')
        await page.getByRole('tab', { name: action, exact: false }).click()
      await page.evaluate(async () => {
        document.querySelector('main').scrollTop = 0
        await document.fonts.ready
        await Promise.all(
          Array.from(document.images, (image) => image.decode()),
        )
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        )
        if (
          !Array.from(document.fonts).some(
            (font) => font.family === 'Source' && font.status === 'loaded',
          )
        )
          throw new Error('Missing print face')
      })
      const result = await page.evaluate(inspect)
      if (
        !action &&
        (!extra.state || extra.state === 'long') &&
        !extra.stops &&
        views.slice(0, 3).includes(view)
      ) {
        const next = page.locator(
          view === 'atlas' ? '.next .place strong' : '.current .words strong',
        )
        const visible = await next.evaluate((name) => {
          const rect = name.getBoundingClientRect()
          const sheet = name.closest('main').getBoundingClientRect()
          return rect.top >= sheet.top && rect.bottom <= sheet.bottom
        })
        if (!visible) result.misses.push('The next stop needs a scroll')
      }
      if (!action && !Object.keys(extra).length) {
        const clipped = await page.evaluate(() => {
          const bottom = document
            .querySelector('main')
            .getBoundingClientRect().bottom
          const rows = document.querySelectorAll(
            '.day-link,.stop-row,summary,.section-controls button,.collar a',
          )
          return Array.from(rows)
            .filter((row) => {
              if (
                !row.checkVisibility() ||
                row.closest('details:not([open]) .stops')
              )
                return false
              const rect = row.getBoundingClientRect()
              return rect.top < bottom && rect.bottom > bottom
            })
            .map((row) => row.innerText)
        })
        for (const row of clipped)
          result.misses.push('The bar cuts through ' + row)
        if (view !== 'stop') {
          const active = page.locator('.bottom [aria-current=page]')
          if (
            (await active.count()) !== 1 ||
            (await active.innerText()).trim() !==
              (view === 'today' ? 'Today' : 'Trips')
          )
            result.misses.push('The current tab is missing')
        }
        if (view === 'atlas') {
          const fullDays = await page
            .locator('.day-link')
            .evaluateAll((rows) => {
              const main = document
                .querySelector('main')
                .getBoundingClientRect()
              return rows.filter(
                (row) => row.getBoundingClientRect().bottom <= main.bottom,
              ).length
            })
          if (width >= 412 && fullDays !== 7)
            result.misses.push('The full week needs a scroll')
          if (
            (await page.locator('.next .seal').textContent()).trim() !==
            'Booked'
          )
            result.misses.push('Missing booking state')
        }
        if (view === 'strip') {
          const order = await page
            .locator('.stop-row .symbol b')
            .allTextContents()
          if (order.join() !== '1,2,3,4,5,6')
            result.misses.push('The strip lost a stop number')
          if ((await page.locator('.past .start').count()) !== 3)
            result.misses.push('The list must mark three earlier stops')
        }
        if (width === 565 && ['stop', 'today'].includes(view)) {
          const gap = await page.evaluate(() => {
            const bottom = document
              .querySelector('main')
              .getBoundingClientRect().bottom
            const end = document.querySelector('.tools, .today .fold')
            return bottom - end.getBoundingClientRect().bottom
          })
          if (gap < 0 || gap > 24)
            result.misses.push('Unused space under the page: ' + gap)
        }
        if (width === 390 && ['atlas', 'strip'].includes(view)) {
          const title = page.locator(
            view === 'strip' ? '.pager .hand' : '.days > .current .day-name',
          )
          const fits = await title.evaluate((el) => {
            const original = el.textContent
            el.textContent = 'Lisbon + Porto + Sintra'
            const ok =
              el.scrollWidth <= el.clientWidth &&
              el.scrollHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight)
            el.textContent = original
            return ok
          })
          if (!fits) result.misses.push('Long day name does not fit')
        }
      }
      if (extra.state === 'long') {
        const toggle = page.locator('#name-toggle')
        await toggle.press('Enter')
        const clipped = await toggle
          .locator('bdi')
          .evaluate((name) => name.scrollHeight > name.clientHeight)
        if (clipped) result.misses.push('The full name stays hidden')
        await toggle.press('Enter')
        await toggle.blur()
        await page.locator('main').evaluate((sheet) => sheet.scrollTo(0, 0))
      }
      report[id] = result
      if (result.misses.length) {
        failures.push(`${id}\n  ${result.misses.join('\n  ')}`)
      }
      for (const [, , ratio] of result.lines)
        worstRatio = Math.min(ratio, worstRatio)
      if (pictures && !action && (!review || !Object.keys(extra).length)) {
        await page.screenshot({ path: join(output, id + '.png') })
        if (!review) {
          await page.addStyleTag({ content: grid })
          await page.screenshot({ path: join(output, id + '-grid.png') })
        }
      }
    }
    for (const [width, height] of sizes) {
      if (engine === firefox && width !== 565) continue
      if (review && engine === chromium && width !== 390) continue
      await page.setViewportSize({ width, height })
      for (const edition of ['day', 'night']) {
        if (review && edition !== (engine === firefox ? 'night' : 'day'))
          continue
        for (const view of views) await check(view, edition)
        if (width < 960) {
          await check('stop', edition, { day: '3', item: '5' })
          await check('stop', edition, { day: '7', item: '3' })
          for (const state of states) await check('atlas', edition, { state })
          for (const stops of ['1', '12', '49'])
            for (const view of views.slice(0, 3))
              await check(view, edition, { stops })
          for (const action of ['open', 'bookings', 'budget'])
            await check('atlas', edition, {}, action)
        }
      }
    }
    // Exercise the same controls a reviewer uses with a local copy.
    await page.setViewportSize({ width: 1400, height: 1080 })
    await page.goto(
      new URL('index.html?view=compare&size=412+%C3%97+915', base).href,
    )
    if ((await page.locator('iframe').count()) !== 3)
      failures.push('The gallery did not present all three samples')
    await page.locator('[name=size]').selectOption({ label: '320 × 568' })
    await page.locator('[name=edition]').selectOption('day')
    await page.locator('[name=view]').selectOption('atlas')
    const sample = page.frameLocator('iframe')
    await sample.locator('html[data-edition=day]').waitFor()
    if (
      (await sample.locator('body').evaluate((body) => body.clientWidth)) !==
      320
    )
      failures.push('The gallery did not keep the phone width')
    const index = sample.locator('.day-link')
    if ((await index.count()) !== 7) failures.push('The sample lost a day')
    await index.nth(3).press('Enter')
    await sample.locator('body.strip').waitFor()
    await sample.getByRole('link', { name: /Oceanário de Lisboa/ }).click()
    await sample.getByRole('dialog').waitFor()
    await sample.getByRole('link', { name: 'Close' }).click()
    await sample.locator('body.strip').waitFor()
    await sample.getByRole('link', { name: 'Whole trip' }).click()
    await index.first().press('Enter')
    await sample.getByRole('link', { name: /EX101/ }).click()
    await sample.getByRole('dialog').waitFor()
    await sample.getByRole('link', { name: 'Close' }).click()
    await sample.getByRole('link', { name: 'Whole trip' }).click()
    await sample.getByRole('tab', { name: 'Plan' }).press('ArrowRight')
    await sample.getByRole('tabpanel', { name: 'Bookings' }).waitFor()
    await sample.getByRole('tab', { name: 'Bookings' }).press('End')
    await sample.getByRole('tabpanel', { name: 'Budget' }).waitFor()
    for (const view of ['folded', 'strip']) {
      await page.locator('[name=view]').selectOption(view)
      await sample.locator('body.' + view).waitFor()
      await sample
        .locator('.earlier summary')
        .filter({ hasText: 'Earlier' })
        .press('Enter')
      await sample.getByRole('link', { name: /Castelo de São Jorge/ }).waitFor()
      await sample.getByRole('link', { name: 'Next day' }).click()
      await sample.locator('.pager').getByText('Train to Porto').waitFor()
    }
    await page.locator('[name=view]').selectOption('atlas')
    for (const count of ['1', '12', '49']) {
      await page.locator('[name=stops]').selectOption(count)
      await sample
        .getByRole('img', {
          name: count + (count === '1' ? ' stop' : ' stops'),
        })
        .waitFor()
      await sample.locator('#toggle').click()
      if ((await sample.locator('.stop-row:visible').count()) !== Number(count))
        failures.push('Wrong stop count for ' + count)
      await sample.locator('#toggle').click()
      if (await sample.locator('.stop-row:visible').count())
        failures.push('Closing the index left stops open')
    }
    await page.goto(base.href + '?view=stop')
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (code) => {
            document.body.dataset.copied = code
          },
        },
      })
    })
    await page.getByRole('button', { name: 'Copy the code EXAMPLE1' }).click()
    if ((await page.locator('body').getAttribute('data-copied')) !== 'EXAMPLE1')
      failures.push('The copy button did not send the booking code')
    await page.goto(base.href + '?view=atlas')
    await page.getByRole('button', { name: 'Find a place' }).click()
    await page.locator('#keyword').fill('Lisboa')
    await page.locator('#places').getByText('Oceanário de Lisboa').waitFor()
    await page.locator('#keyword').press('Escape')
    await page.locator('#places').waitFor({ state: 'hidden' })
    // A one-pixel shift and a low-contrast heading must fail.
    await page.setViewportSize({ width: 565, height: 1030 })
    await page.goto(base.href)
    await page.addStyleTag({
      content: 'h1{position:relative;top:1px;left:1px;color:var(--paper)}',
    })
    await page.evaluate(() => document.fonts.ready)
    const { misses } = await page.evaluate(inspect)
    for (const reason of ['left at', 'top at', 'baseline', 'contrast']) {
      if (!misses.some((text) => text.includes(reason)))
        failures.push('The control case missed ' + reason)
    }
  } catch (error) {
    failures.push(engine.name() + ': ' + String(error))
  } finally {
    clearTimeout(timeout)
    await browser.close()
  }
}
for (const engine of [chromium, firefox]) await checkBrowser(engine)
await writeFile(
  join(output, 'report.json'),
  JSON.stringify(report, null, 2) + '\n',
)
await writeFile(join(output, 'misses.txt'), failures.join('\n'))
console.log(
  `${Object.keys(report).length} samples. Lowest contrast ${worstRatio.toFixed(2)} to 1. ${failures.length} failures. See ${output}`,
)
if (failures.length) {
  console.error(failures.slice(0, 2).join('\n'))
  process.exitCode = 1
}

function inspect() {
  const edges = []
  const lines = []
  const misses = []
  const controls = []
  const canvas = document.createElement('canvas').getContext('2d')
  const sheet = document.body.getBoundingClientRect()
  const origin = sheet.left + 16
  const width = sheet.width - 32
  const edgeTolerance = 0.04
  const near = (a, b) => Math.abs(a - b) <= edgeTolerance
  const onStep = (n) => near(n, 4 * Math.round(n / 4))
  const nameOf = (element) => element.id || element.className || element.tagName
  const shown = (element) =>
    element.checkVisibility({ visibilityProperty: true }) &&
    !element.closest(
      'details:not([open]) .stops,details:not([open]) .empty-day',
    )
  // Fractional track edges anchor their own 4 px insets.
  const trackLines = [origin, origin + width]
  for (const size of innerWidth >= 960 ? [2, 3, 4, 6, 12] : [2, 3, 4]) {
    for (let column = 1; column < size; column++) {
      const start = origin + ((width + 8) * column) / size
      trackLines.push(start - 8, start)
    }
  }
  const edge = (name, where, value, pass) => {
    edges.push([name, where, value])
    if (!pass) misses.push(`${name} ${where} at ${value}`)
  }
  for (const element of document.querySelectorAll(
    'header,nav,section,article,.atlas-map,.day-map,.neat,.drawing,.collar,.pager,.strip-body,.next,.days,.stops,li,details,.booking,.destination,.notice,.tools,.stub,.tear,.memo,.changes,.intro,.section-controls,.clipping,h1,h2,button,input,a,summary',
  )) {
    if (!shown(element)) continue
    const {
      left,
      top,
      right,
      bottom,
      width: w,
      height: h,
    } = element.getBoundingClientRect()
    const name = nameOf(element)
    for (const [side, x] of [
      ['left', left],
      ['right', right],
    ]) {
      edge(
        name,
        side,
        x,
        side === 'left' && element.matches('.atlas .mast h1')
          ? near(x, origin)
          : trackLines.some((t) => onStep(x - t)),
      )
    }
    edge(name, 'top', top, onStep(top))
    edge(name, 'bottom', bottom, onStep(bottom) || near(bottom, innerHeight))
    if (element.matches('a,button,summary,input')) {
      if (w < 48 || h < 48) misses.push(`${name} tap area ${w} by ${h}`)
      controls.push({
        name,
        top,
        left,
        right,
        bottom,
        scrolls: element.closest(
          innerWidth < 960 ? '.leaf-content, main' : 'main',
        ),
      })
    }
    if (
      ((innerWidth < 960 &&
        element.matches('header,nav.parts,.neat,.days,.stub,.memo,.next')) ||
        element.matches('header')) &&
      !element.closest('.strip-body')
    ) {
      if (!near(left, origin) || !near(right, origin + width))
        misses.push(`${name} misses the side margin`)
    }
  }
  for (const [i, a] of controls.entries()) {
    for (const b of controls.slice(i + 1)) {
      // A fixed bar clips the scrollable sheet. Compare targets in the same scroll area.
      if (a.scrolls !== b.scrolls) continue
      const distance = Math.max(
        a.left - b.right,
        b.left - a.right,
        a.top - b.bottom,
        b.top - a.bottom,
      )
      if (distance < 8 - edgeTolerance)
        misses.push(`${a.name} to ${b.name} gap ${distance}`)
    }
  }
  const rgb = (value) => value.match(/[\d.]+/g).map(Number)
  function luminance(values) {
    const [r, g, b] = values.map((value) => {
      const c = value / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return r * 0.2126 + g * 0.7152 + b * 0.0722
  }
  function ground(element) {
    if (element.closest('.memo')) {
      const color = getComputedStyle(document.querySelector('.memo path'))
      const opacity = Number(color.fillOpacity)
      const paper = rgb(
        getComputedStyle(document.documentElement).backgroundColor,
      )
      return rgb(color.fill).map(
        (value, i) => value * opacity + paper[i] * (1 - opacity),
      )
    }
    if (element.closest('.maplabel'))
      return rgb(getComputedStyle(element).webkitTextStrokeColor)
    for (let p = element; p; p = p.parentElement) {
      const color = rgb(getComputedStyle(p).backgroundColor)
      if (color[3] !== 0) return color
    }
    throw new Error('A text has no paper')
  }
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let node
  while ((node = nodes.nextNode())) {
    const text = node.textContent.trim()
    const parent = node.parentElement
    if (!text || parent.closest('script,style,svg') || !shown(parent)) continue
    const style = getComputedStyle(parent)
    const ink = luminance(rgb(style.color))
    const bg = luminance(ground(parent))
    const ratio = (Math.max(ink, bg) + 0.05) / (Math.min(ink, bg) + 0.05)
    canvas.font =
      style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
    const ascent = canvas.measureText(text).fontBoundingBoxAscent
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) {
      if (!rect.width || !rect.height) continue
      // Gecko reports fractional font metrics. Compare the painted pixel at 1×.
      const baseline = Math.round(rect.top + ascent)
      lines.push([text, baseline, ratio])
      if (!onStep(baseline - 2)) misses.push(`${text} baseline at ${baseline}`)
      if (ratio < 4.5) misses.push(`${text} contrast ${ratio.toFixed(2)}`)
      if (![13, 17, 32].includes(parseFloat(style.fontSize)))
        misses.push(`${text} type ${style.fontSize}`)
      if (rect.left < sheet.left - 0.1 || rect.right > sheet.right + 0.1)
        misses.push(`${text} runs off the page`)
    }
  }
  if (!edges.length || !lines.length) misses.push('Empty sample')
  if (/\b(null|undefined)\b/.test(document.body.innerText))
    misses.push('An absent fact leaked into the sample')
  for (const tab of document.querySelectorAll('[role=tab]')) {
    const panel = document.getElementById(tab.getAttribute('aria-controls'))
    if (
      !panel ||
      panel.getAttribute('aria-labelledby') !== tab.id ||
      panel.hidden === (tab.getAttribute('aria-selected') === 'true')
    )
      misses.push('Unlinked tab ' + tab.id)
  }
  if (document.querySelector('main').scrollWidth > sheet.width)
    misses.push('Horizontal scroll')
  return { edges, lines, misses }
}
