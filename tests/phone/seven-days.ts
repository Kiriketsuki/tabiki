import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * The made-up trip with one booking, one code and one address for each day, and
 * the stop that Today must show at the chosen time.
 */
export interface Day {
  readonly number: number
  readonly date: string
  readonly time: string
  readonly stop: string
  readonly start: string
  readonly address: string
  readonly code: string
  readonly bookingId: string
  readonly booking: string
  /** The number of stops in the plan of this day. */
  readonly stops: number
  /** The id of a stop whose booking and address only this test adds. */
  readonly added?: string
}

export const DAYS: readonly Day[] = [
  {
    number: 1,
    date: '2027-05-10',
    time: '11:05',
    stop: 'Leave bags at Sample House Lisbon',
    start: '11:10',
    address: 'Rua do Exemplo 5, Lisbon',
    code: 'EXAMPLE2',
    bookingId: 'sample-hotel-lisbon',
    booking: 'Sample House Lisbon',
    stops: 6,
  },
  {
    number: 2,
    date: '2027-05-11',
    time: '09:00',
    stop: 'Jerónimos Monastery',
    start: '09:30',
    address: 'Praça do Exemplo 2, Lisbon',
    code: 'EXAMPLE4',
    bookingId: 'sample-monastery',
    booking: 'Monastery visit',
    stops: 6,
    added: 'monastery',
  },
  {
    number: 3,
    date: '2027-05-12',
    time: '09:45',
    stop: 'Pena Palace',
    start: '10:00',
    address: 'Estrada do Exemplo 3, Sintra',
    code: 'EXAMPLE5',
    bookingId: 'sample-palace',
    booking: 'Palace visit',
    stops: 6,
    added: 'pena-palace',
  },
  {
    number: 4,
    date: '2027-05-13',
    time: '13:45',
    stop: 'Oceanário de Lisboa',
    start: '14:00',
    address: 'Esplanada do Exemplo 4, Lisbon',
    code: 'EXAMPLE6',
    bookingId: 'sample-aquarium',
    booking: 'Aquarium visit',
    stops: 6,
    added: 'aquarium',
  },
  {
    number: 5,
    date: '2027-05-14',
    time: '13:05',
    stop: 'Check in at Sample House Porto',
    start: '13:30',
    address: 'Rua do Exemplo 12, Porto',
    code: 'EXAMPLE3',
    bookingId: 'sample-hotel-porto',
    booking: 'Sample House Porto',
    stops: 6,
  },
  {
    number: 6,
    date: '2027-05-15',
    time: '08:30',
    stop: 'Livraria Lello',
    start: '09:00',
    address: 'Rua do Exemplo 6, Porto',
    code: 'EXAMPLE7',
    bookingId: 'sample-bookshop',
    booking: 'Bookshop visit',
    stops: 6,
    added: 'bookshop',
  },
  {
    number: 7,
    date: '2027-05-16',
    time: '13:00',
    stop: 'Fly home on EX102',
    start: '13:40',
    address: 'Avenida do Exemplo 7, Porto',
    code: 'EXAMPLE8',
    bookingId: 'sample-flight-home',
    booking: 'Flight home',
    stops: 4,
    added: 'fly-home',
  },
]

const SAMPLE = 'tests/fixtures/portugal-sample'

/** Fails when the file has no such text, so that a change of the sample shows. */
function change(file: string, find: RegExp, next: string): void {
  const text = readFileSync(file, 'utf8')
  if (!find.test(text)) throw new Error(`${file} has no ${String(find)}.`)
  writeFileSync(file, text.replace(find, next))
}

/** Writes the files of the trip into a new folder. */
export function sevenDaysFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'seven-days-'))
  cpSync(SAMPLE, folder, { recursive: true })
  for (const day of DAYS) {
    if (!day.added) continue
    change(
      join(folder, `day-${day.number}.trkip`),
      new RegExp(`(- id: ${day.added}\\n[\\s\\S]*?location:\\n +name: .*\\n)`),
      `$1      address: '${day.address}'\n`,
    )
    change(
      join(folder, 'trip.trkip'),
      /\n---\n(?=This trip is made up)/,
      `
  - id: ${day.bookingId}
    type: activity
    status: confirmed
    name: '${day.booking}'
    confirmation_code: ${day.code}
    provider: 'Example Tickets'
    date_start: '${day.date}'
    date_end: '${day.date}'
    item_ids:
      - ${day.added}
---
`,
    )
  }
  return folder
}

export function sevenDaysZip(): Buffer {
  const folder = sevenDaysFolder()
  const file = join(folder, 'seven-days.zip')
  execFileSync('zip', ['-q', '-r', '-X', file, '.'], { cwd: folder })
  return readFileSync(file)
}

/** What a page shows for one part of a day. */
export type Shown = Readonly<Record<string, string | number>>
interface MapStore {
  readonly map: { loaded(): boolean } | null
  readonly booting: boolean
  readonly error: string | null
}
export type Part = 'save-map' | 'today' | 'plan' | 'ticket'

/**
 * Does one part of the replay as a person does it, with taps only. It finds each
 * control by the name that a screen reader says. It runs in the page, so it must
 * not use anything from outside.
 */
export async function replay(part: Part, day: Day): Promise<Shown> {
  const TIME_LIMIT = part === 'save-map' ? 85_000 : 60_000
  const MAP_LIMIT = 40_000
  const CONTROL = 'button, a, [role=button], [role=tab]'
  const OPEN_WINDOW = 'dialog[open], [role=dialog]'
  const NEXT = '[aria-labelledby="today-next-name"]'
  const TEST = 'section[aria-label="Test day"]'

  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms))
  const wait = async <Found>(
    look: () => Found | undefined | false,
    name: string,
    limit = TIME_LIMIT,
  ): Promise<Found> => {
    const end = performance.now() + limit
    for (;;) {
      const found = look()
      if (found) return found
      if (performance.now() > end) throw new Error(`Not on the screen: ${name}`)
      await pause(50)
    }
  }
  const seen = (css: string, text = '', root: ParentNode = document) =>
    [...root.querySelectorAll<HTMLElement>(css)].find(
      (element) =>
        element.getClientRects().length > 0 && element.innerText.includes(text),
    )
  const nameOf = (element: HTMLElement) =>
    (element.getAttribute('aria-label') ?? element.innerText)
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
  const named = (name: string, scope = 'body') =>
    [...document.querySelectorAll<HTMLElement>(scope)]
      .flatMap((root) => [...root.querySelectorAll<HTMLElement>(CONTROL)])
      .find(
        (element) =>
          element.getClientRects().length > 0 &&
          nameOf(element) === name.toLowerCase(),
      )
  const press = (element: HTMLElement) => {
    element.scrollIntoView({ block: 'nearest' })
    element.click()
  }
  const tap = async (name: string, scope?: string) =>
    press(await wait(() => named(name, scope), `"${name}"`))
  const tapRow = async (text: string) =>
    press(await wait(() => seen(CONTROL, text), `a row with "${text}"`))
  const choose = async (css: string, value: string) => {
    const field = (await wait(() => seen(css), css)) as
      | HTMLInputElement
      | HTMLSelectElement
    // The list of days comes after its field.
    await wait(() => {
      field.value = value
      return field.value === value
    }, `${value} in ${css}`)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
  }
  /** The wanted text, when this part of the page has it. */
  const inside = (css: string, text: string) =>
    seen(css, text) ? text : 'missing'

  if (part === 'save-map') {
    await tap('Find a place')
    await tap('Save map', '[role=region][aria-label="Find a place"]')
    await tap('Save map', OPEN_WINDOW)
    await wait(() => seen(OPEN_WINDOW, 'Map saved'), 'Map saved')
    await wait(
      () => seen(OPEN_WINDOW, 'Ready for flight mode'),
      'Ready for flight mode',
    )
    const panel = seen(OPEN_WINDOW)?.innerText ?? ''
    await tap('Close', OPEN_WINDOW)
    return { panel }
  }

  if (part === 'today') {
    if (named('Change', TEST)) await tap('Change', TEST)
    else {
      await tap('Settings')
      await tap('Choose a day')
    }
    await choose('#test-day', day.date)
    await choose('#test-time', day.time)
    press(
      await wait(
        () => seen(`:is(${OPEN_WINDOW}) button[type=submit]`),
        'the start of the test',
      ),
    )
    await wait(() => seen(TEST, day.time), `the test at ${day.time}`)
    if (!location.pathname.endsWith('/today')) await tap('Today')
    await wait(() => seen(NEXT, day.stop), `"${day.stop}" as the next stop`)
    const map = await wait(
      () => document.querySelector('.today-map__canvas--drawn'),
      'the small map',
      MAP_LIMIT,
    ).then(
      () => 'shows',
      () => 'missing',
    )
    return {
      stop: day.stop,
      start: inside(NEXT, day.start),
      address: inside(NEXT, day.address),
      code: inside(NEXT, day.code),
      map,
    }
  }

  if (part === 'plan') {
    await tap('Plan', 'main')
    const name = new RegExp(`\\bDay ${day.number}\\b`)
    const card = () =>
      [...document.querySelectorAll<HTMLElement>('[data-day-id]')].find(
        (element) => name.test(element.innerText),
      )
    const found = await wait(card, `Day ${day.number}`)
    if (found.getAttribute('aria-expanded') === 'false') press(found)
    const items = () => [...(card()?.querySelectorAll('[data-item-id]') ?? [])]
    await wait(
      () => items().some((item) => item.textContent?.includes(day.stop)),
      `"${day.stop}" in the plan`,
    )
    const stops = items().length

    // The app keeps its large map in a store. The map is complete when each
    // street of the picture is there.
    const start = performance.now()
    const { $pinia } = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: {
            globalProperties: { $pinia: { _s: Map<string, MapStore> } }
          }
        }
      }
    ).__vue_app__.config.globalProperties
    const store = () => $pinia._s.get('map-core')
    return wait(() => store()?.map?.loaded(), 'the large map', MAP_LIMIT).then(
      () => ({
        stops,
        plan: 'shows',
        planSeconds: Math.round((performance.now() - start) / 1000),
      }),
      () => {
        const { map, booting, error } = store() ?? {}
        const state = { hasMap: Boolean(map), booting, error }
        return { stops, plan: `missing ${JSON.stringify(state)}` }
      },
    )
  }

  // The ticket stays open, so that the picture shows it.
  await tap('Bookings')
  // A stop in the plan can have the name of its booking.
  await wait(() => !seen('[data-item-id]'), 'the bookings without the plan')
  await tapRow(day.booking)
  await tap('Open ticket.pdf')
  // The page is there when the note "Opening page 1" next to it is gone.
  const canvas = (await wait(
    () =>
      seen(
        `:is(${OPEN_WINDOW}):has([aria-live]) :not(:has(> [role=status])) > canvas`,
      ),
    'the page of the ticket',
  )) as HTMLCanvasElement
  const middle = canvas
    .getContext('2d')
    ?.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
  return {
    // Page one of the made-up ticket has a red rectangle in the middle.
    ticket:
      String(middle) === '255,0,0,255' ? 'shows' : `wrong: ${String(middle)}`,
  }
}

/** One row for each day. A wrong or missing value stands in bold. */
export function rowOf(day: Day, shown: Shown): string {
  const wanted: Shown = {
    stop: day.stop,
    start: day.start,
    address: day.address,
    code: day.code,
    map: 'shows',
    stops: day.stops,
    plan: 'shows',
    ticket: 'shows',
  }
  const cells = Object.entries(wanted).map(([name, value]) => {
    const found = shown[name] ?? 'missing'
    return found === value ? `${found}` : `**${found || 'empty'}**`
  })
  return `| ${day.number} | ${day.date}, ${day.time} | ${cells.join(' | ')} |`
}

export const TABLE_HEAD = [
  '| Day | Test time | Next stop | Its time | Address | Code | Small map | Stops in the plan | Large map | Ticket |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
]
