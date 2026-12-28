import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { control, field, inWindow, row, tab, type Page } from './page.ts'
import type { Phone } from './phones.ts'

const SAMPLE = 'tests/fixtures/portugal-sample'
const STOP = 'Lunch at the food market'
const NEW_STOP = 'Lunch by the river'
const FIRST_DAY = { css: '[data-day-id]', text: 'Day 1' }
const NOTE = 'Bring the made-up tickets'
const TAB_BAR = 'nav[aria-label="Main navigation"]'
const TRIPS = '[aria-label="Your trips"]'
const TRIP = `//*[@aria-label="Your trips"]${row('Portugal Sample')}`
const BOOKING = row('Flight to Lisbon')
/** The bar can end up to this much lower, on the next line of the paper. */
const PAPER_LINE = 4
const OPENINGS = 5

/** What a step found out, for the table of the run. */
export type Facts = Readonly<Record<string, string | number | boolean>>

export interface Step {
  readonly name: string
  /** After a fault here, the later steps have nothing to work with. */
  readonly isBase?: boolean
  readonly run: (page: Page, phone: Phone) => Promise<Facts | void>
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`

function sampleZip(): Buffer {
  const file = join(process.env['RUNNER_TEMP'] ?? '.', 'portugal-sample.zip')
  execFileSync('zip', ['-q', '-r', '-X', file, '.'], { cwd: SAMPLE })
  return readFileSync(file)
}

function screenFacts(tabBar: string) {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'
  document.body.append(probe)
  const { paddingTop, paddingBottom } = getComputedStyle(probe)
  probe.remove()
  const tabs = document.querySelector(tabBar)?.getBoundingClientRect()
  const gl = document.createElement('canvas').getContext('webgl2')
  return {
    browser: navigator.userAgent,
    innerWidth,
    innerHeight,
    devicePixelRatio,
    screen: `${screen.width} x ${screen.height}`,
    'safe-area-inset-top': paddingTop,
    'safe-area-inset-bottom': paddingBottom,
    'tab bar height': tabs?.height ?? 0,
    'space below the tab bar': innerHeight - (tabs?.bottom ?? 0),
    'dark mode': matchMedia('(prefers-color-scheme: dark)').matches,
    WebGL: gl ? String(gl.getParameter(gl.RENDERER)) : 'none',
  }
}

function tabBarSizes(tabBar: string) {
  const bar = document.querySelector(tabBar)
  if (!bar) throw new Error('The page has no tab bar.')
  const { top, bottom, height } = bar.getBoundingClientRect()
  const links = [...bar.querySelectorAll('a')].map((link) =>
    link.getBoundingClientRect(),
  )
  const round = (value: number) => Math.round(value * 10) / 10
  return {
    height: round(height),
    above: round(Math.min(...links.map((link) => link.top)) - top),
    below: round(bottom - Math.max(...links.map((link) => link.bottom))),
    gap: round(innerHeight - bottom),
  }
}

const openDays = (page: Page) => page.tap('Open all days')

async function reload(page: Page): Promise<number> {
  await page.driver.reload()
  return page.see(FIRST_DAY)
}

export const STEPS: readonly Step[] = [
  {
    name: 'Open Tabiki',
    isBase: true,
    async run(page, phone) {
      await page.driver.open(phone.site.address)
      const age = await page.see({ css: TAB_BAR, text: 'Trips' })
      await page.see({ css: TRIPS, text: 'No trips yet' })
      const height = await page.driver.run(() => innerHeight)
      if (!height) throw new Error('Something covers the page.')
      return {
        'first screen': seconds(age),
        ...(await page.driver.run(screenFacts, TAB_BAR)),
      }
    },
  },
  {
    name: 'Answer the question at the start',
    run: (_page, phone) => phone.allowData(),
  },
  {
    name: 'Check the tab bar',
    async run(page) {
      const { height, above, below, gap } = await page.driver.run(
        tabBarSizes,
        TAB_BAR,
      )
      const facts = `The bar is ${height} px high, with ${above} px above its links and ${below} px below them. ${gap} px stay below the bar.`
      // A browser has its own bar below the page, so the bar needs no inset here.
      if (Math.abs(gap) > 1 || below - above > PAPER_LINE)
        throw new Error(facts)
      return { 'tab bar': facts }
    },
  },
  {
    name: 'Import the made-up trip',
    isBase: true,
    async run(page) {
      await page.tap('Add. New trip or import')
      await page.tap('Import a trip')
      await page.see({ css: 'button', text: 'Choose a file' })
      await page.chooseFile(
        'input[type=file]',
        'portugal-sample.zip',
        'application/zip',
        sampleZip(),
      )
      const time = await page.timeTap(control('Import'), FIRST_DAY)
      return { 'from the tap to the first day': seconds(time) }
    },
  },
  {
    name: 'Answer the question after the import',
    run: (_page, phone) => phone.allowData(),
  },
  {
    name: 'See the map',
    async run(page) {
      await page.see({ css: '.maplibregl-canvas' })
      // The map has no sign for "all tiles are here", so the picture comes later.
      await new Promise((resolve) => setTimeout(resolve, 12_000))
    },
  },
  {
    name: 'Open the trip from the list',
    async run(page) {
      const times: number[] = []
      for (let turn = 0; turn < OPENINGS; turn++) {
        await page.tap('Trips')
        await page.see({ css: TRIPS, text: 'Portugal Sample' })
        times.push(await page.timeTap(TRIP, FIRST_DAY))
      }
      return { 'from the tap to the first day': times.map(seconds).join(', ') }
    },
  },
  {
    name: 'Reload the trip',
    async run(page) {
      const times: number[] = []
      for (let turn = 0; turn < OPENINGS; turn++) {
        times.push(await reload(page))
      }
      return {
        'from the reload to the first day': times.map(seconds).join(', '),
      }
    },
  },
  {
    name: 'Change a stop',
    async run(page) {
      await openDays(page)
      await page.driver.tap(row(STOP))
      await page.tap('Edit')
      await page.driver.type(inWindow(field('Name')), NEW_STOP)
      const time = await page.timeTap(control('Save'), {
        css: 'button',
        text: NEW_STOP,
      })
      await reload(page)
      await openDays(page)
      await page.see({ css: 'button', text: NEW_STOP })
      return { 'from "Save" to the new name': seconds(time) }
    },
  },
  {
    name: 'Write a note for a day',
    async run(page) {
      await page.tap('Add a note')
      await page.driver.type(inWindow(field('Note')), NOTE)
      const time = await page.timeTap(inWindow(control('Save')), {
        css: 'button',
        text: NOTE,
      })
      return { 'from "Save" to the note': seconds(time) }
    },
  },
  {
    name: 'Add a PDF ticket',
    async run(page) {
      await page.driver.tap(tab('Bookings'))
      const time = await page.timeTap(BOOKING, {
        css: 'button',
        text: 'Add a file',
      })
      await page.chooseFile(
        'input[type=file][accept*=pdf]',
        'ticket.pdf',
        'application/pdf',
        readFileSync('tests/fixtures/ticket.pdf'),
      )
      await page.see({ css: '[role=status]', text: 'Ready for offline use.' })
      return { 'from the tap to the booking': seconds(time) }
    },
  },
  {
    name: 'Reload without signal',
    isBase: true,
    async run(page, phone) {
      await page.driver.run(async () => {
        await navigator.serviceWorker.ready
      })
      await phone.cutSignal()
      const isReachable = await page.driver.run(() =>
        fetch(`/no-signal-${Date.now()}`, { cache: 'no-store' }).then(
          () => true,
          () => false,
        ),
      )
      if (isReachable) throw new Error('The phone still has a signal.')
      await page.driver.open(`${phone.site.address}/trips/portugal-sample`)
      const age = await page.see(FIRST_DAY)
      await openDays(page)
      await page.see({ css: 'button', text: NEW_STOP })
      return {
        'from the reload to the first day': seconds(age),
        'navigator.onLine': await page.driver.run(() => navigator.onLine),
      }
    },
  },
  {
    name: 'Open a booking without signal',
    async run(page) {
      await page.driver.tap(tab('Bookings'))
      const time = await page.timeTap(BOOKING, {
        css: 'p',
        text: 'ticket.pdf',
      })
      return { 'from the tap to the booking': seconds(time) }
    },
  },
  {
    name: 'Open the PDF ticket without signal',
    async run(page) {
      // The canvas has its label at once. The page is there when the note
      // "Opening page 1" next to it is gone.
      const time = await page.timeTap(control('Open ticket.pdf'), {
        css: ':is(dialog, [role=dialog]):has([aria-live]) :not(:has(> [role=status])) > canvas',
      })
      const colour = await page.driver.run(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
          ':is(dialog, [role=dialog]) canvas',
        )
        if (!canvas) return 'no page'
        return String(
          canvas
            .getContext('2d')
            ?.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data,
        )
      })
      // Page one of this made-up ticket has a red rectangle in the middle.
      if (colour !== '255,0,0,255') throw new Error(`Wrong page: ${colour}`)
      return { 'from the tap to the ticket': seconds(time) }
    },
  },
  {
    name: 'Close the PDF ticket without signal',
    async run(page) {
      await page.driver.tap(inWindow(control('Close')))
      await page.see({ css: 'button', text: 'Add a file' })
    },
  },
  {
    name: 'Read the note without signal',
    async run(page, phone) {
      await page.driver.open(`${phone.site.address}/trips/portugal-sample`)
      await page.see(FIRST_DAY)
      await page.driver.tap(row('Day 1'))
      await page.see({ css: 'button', text: NOTE })
    },
  },
  {
    name: 'Open the budget without signal',
    async run(page, phone) {
      await page.driver.open(`${phone.site.address}/trips/portugal-sample`)
      await page.see(FIRST_DAY)
      const time = await page.timeTap(tab('Budget'), {
        css: '[role=tabpanel]',
        text: 'udget',
      })
      return { 'from the tap to the budget': seconds(time) }
    },
  },
  {
    name: 'Open Today with a test day',
    async run(page) {
      await page.tap('Settings')
      await page.tap('Choose a day')
      await page.see({ css: '#test-day' })
      await page.choose('#test-day', '2027-05-14')
      await page.choose('#test-time', '13:05')
      const time = await page.timeTap(control('Start the test'), {
        css: 'main',
        text: '13:30',
      })
      return { 'from the tap to the next stop': seconds(time) }
    },
  },
  {
    name: 'Skip a stop on Today',
    async run(page) {
      const time = await page.timeTap(control('Skip'), {
        css: 'button',
        text: 'Undo',
      })
      await page.see({
        css: '[aria-labelledby="today-next-name"]',
        text: '14:15',
      })
      return { 'from the tap to "Undo"': seconds(time) }
    },
  },
  {
    // A backup refuses the changed plan of a test day.
    name: 'Take the skip back',
    async run(page) {
      const time = await page.timeTap(control('Undo'), {
        css: '[aria-labelledby="today-next-name"]',
        text: '13:30',
      })
      return { 'from the tap to the old plan': seconds(time) }
    },
  },
  {
    name: 'Save a backup',
    async run(page, phone) {
      await phone.restoreSignal()
      await page.tap('Settings')
      await page.see({ css: 'button', text: 'Back up everything' })
      const canShare = await page.driver.run(
        () =>
          navigator.canShare?.({
            files: [new File(['a'], 'a.zip', { type: 'application/zip' })],
          }) ?? false,
      )
      await page.tap('Back up everything')
      return {
        'the browser can share a ZIP file': canShare,
        ...(await phone.takeBackup(page)),
      }
    },
  },
  {
    name: 'Open the menu of the browser',
    run: (_page, phone) => phone.showMenu(),
  },
]
