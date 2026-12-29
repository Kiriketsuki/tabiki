/**
 * Walks through Tabiki on a virtual iPhone, where no tool can tap for us. The iPhone
 * check puts this script into a copy of the app. The first start brings a trip with a
 * ticket and saves its map. Each later start opens them again. The Mac names the kind of
 * the start in a file. Each line in the log starts with WALK.
 */
import { DAY, type Phase, PHASES, SAID, STOPS } from './lines'
import { checkReportCleanup } from '../database/report-cleanup'
import { checkExportCleanup } from './export'

const STAGE = 'walk:stage'
const TRIP = 'Portugal Sample'
const BOOKING = '/trips/portugal-sample/bookings/sample-flight-out'
const STEP_LIMIT = 120_000
const PICTURE_LIMIT = 240_000
const WINDOW = ':is(dialog, [role="dialog"])'
const MAP_LIMIT = 300_000
/** An empty page has no dark point, and the letters have some thousand. */
const DARK_POINTS = 1000

const say = (words: string) => console.log(`WALK ${words}`)
const seconds = () => `${(performance.now() / 1000).toFixed(1)} s`

async function until<T>(
  what: string,
  find: () => T | undefined | null | false,
  limit = STEP_LIMIT,
): Promise<T> {
  const end = performance.now() + limit
  for (;;) {
    const found = find()
    if (found) return found
    if (performance.now() > end) throw new Error(`Not there: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

/** A Mac can be slow. It puts this file into the app when it has its picture. */
async function untilSeen(part: string): Promise<void> {
  const end = performance.now() + PICTURE_LIMIT
  for (;;) {
    const answer = await fetch(`/seen-${part}.txt?${performance.now()}`).catch(
      () => undefined,
    )
    if (answer?.ok && (await answer.text()) === part) return
    if (performance.now() > end) throw new Error(`No picture of: ${part}`)
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

/** Without this file, a start could not know that it lost its trip. */
async function phaseOfTheStart(): Promise<Phase> {
  const answer = await fetch(`/walk-phase.txt?${performance.now()}`)
  const words = await answer.text()
  const phase = PHASES.find((name) => name === words)
  if (!phase) throw new Error('The Mac did not name the kind of this start.')
  return phase
}

const nameOf = (element: Element) =>
  (element.getAttribute('aria-label') ?? element.textContent).trim()

/** Waits for a button or a link with this name, and taps it. */
async function tap(name: string, inside = 'body'): Promise<void> {
  const button = await until(name, () =>
    [
      ...document.querySelectorAll<HTMLElement>(`${inside} :is(button, a)`),
    ].find(
      (element) =>
        nameOf(element) === name && !(element as HTMLButtonElement).disabled,
    ),
  )
  button.click()
}

const text = (words: string, limit?: number) =>
  until(words, () => document.body.textContent.includes(words), limit)

async function restoreBackup(): Promise<void> {
  await tap('Settings')
  await until('an open database', () =>
    [...document.querySelectorAll('button')].some(
      (button) => nameOf(button) === 'Restore' && !button.disabled,
    ),
  )
  const answer = await fetch('/walk-backup.zip')
  const files = new DataTransfer()
  files.items.add(new File([await answer.blob()], 'backup.zip'))
  const input = document.querySelector<HTMLInputElement>(
    'input[aria-label="Choose a backup"]',
  )
  if (!input) throw new Error('Not there: the choice of a backup')
  input.files = files.files
  input.dispatchEvent(new Event('change'))
  await text('restored')
}

async function readLicences(): Promise<void> {
  if (navigator.onLine) throw new Error('The page has a signal.')
  await tap('Settings')
  await tap('Open source licences')
  await text('@vue/runtime-dom')
  const search = document.querySelector<HTMLInputElement>('input[type=search]')
  if (!search) throw new Error('No field for the licence search.')
  search.value = '@capacitor/ios'
  search.dispatchEvent(new Event('input', { bubbles: true }))
  const part = await until('the iPhone licence', () => {
    const rows = document.querySelectorAll('summary')
    if (rows.length === 1 && nameOf(rows[0]).includes('@capacitor/ios'))
      return rows[0]
  })
  part.click()
  await text('MIT License')
  say(SAID.licences)
  await untilSeen('licences')
  await tap('Back to Settings')
  await until('the return to Settings', () => {
    const title = document.querySelector('h1')
    return title && nameOf(title) === 'Settings'
  })
}

async function openTrip(): Promise<void> {
  await tap('Trips')
  const row = await until(TRIP, () =>
    [...document.querySelectorAll<HTMLElement>('.field-journal button')].find(
      (button) => nameOf(button).includes(TRIP),
    ),
  )
  row.click()
}

async function countStops(): Promise<void> {
  await tap('Open all days')
  await until(
    `${STOPS} stops`,
    () => document.querySelectorAll('[data-item-id]').length === STOPS,
  )
}

async function saveMap(): Promise<void> {
  await tap('Save the map for use without a signal')
  await tap('Save map', WINDOW)
  await text('Ready for flight mode', MAP_LIMIT)
}

function darkPoints(): number {
  const canvas = document.querySelector<HTMLCanvasElement>(`${WINDOW} canvas`)
  if (!canvas?.width || !canvas.height) return 0
  const { width, height } = canvas
  const image = canvas.getContext('2d')?.getImageData(0, 0, width, height)
  const { data = new Uint8ClampedArray() } = image ?? {}
  let dark = 0
  for (let at = 0; at < data.length; at += 4) {
    if (data[at] < 100 && data[at + 3] > 200) dark++
  }
  return dark
}

async function openTicket(): Promise<void> {
  const button = await until('the ticket', () =>
    [...document.querySelectorAll('button')].find((element) =>
      nameOf(element).startsWith('Open ticket'),
    ),
  )
  button.click()
  await until('the letters of the ticket', () => darkPoints() > DARK_POINTS)
}

async function walk(): Promise<void> {
  const phase = await phaseOfTheStart()
  const stage = localStorage.getItem(STAGE)
  if (stage !== (phase === 'setup' ? null : 'ready'))
    throw new Error(`The start "${phase}" found the stage "${stage}".`)
  await until('the list of trips', () =>
    document.querySelector('.field-journal'),
  )
  say(`OPEN after ${seconds()}`)
  if (phase === 'save' || phase === 'save-restart') {
    if (
      localStorage.getItem('tabiki.lastBackup') ||
      localStorage.getItem('tabiki.lastBackupTrips')
    )
      throw new Error('A backup counted without an answer from Files.')
    if (phase === 'save-restart') return say(SAID.saveRestart)
    await tap('Settings')
    await tap('Back up everything')
    await text('Saving…')
    return say(SAID.save)
  }
  if (phase === 'cleanup') {
    await checkReportCleanup()
    return say(SAID.cleanup)
  }
  if (phase === 'report') {
    if (navigator.onLine) throw new Error('The page has a signal.')
    await tap('Settings')
    await tap('Make a report')
    await text('Stops: 40')
    await tap('Share the report', WINDOW)
    return say(SAID.report)
  }
  if (phase === 'setup') {
    if ((await checkExportCleanup()) === 'reload') {
      location.reload()
      return
    }
    say('STEP The phone checked space, concurrent saves and the private copy')
    await restoreBackup()
    say('STEP The trip and its ticket are in the app')
    await openTrip()
    await saveMap()
    await tap('Close', WINDOW)
    await countStops()
    say(SAID.stops)
    localStorage.setItem(STAGE, 'ready')
    return say(SAID.saved)
  }
  if (phase === 'offline') await readLicences()
  await openTrip()
  await until('the map', () => document.querySelector('.maplibregl-canvas'))
  if (phase === 'offline') {
    if (navigator.onLine) throw new Error('The page has a signal.')
    await text('No signal. You see your saved map.')
    say(SAID.offline)
  }
  say(`${SAID.map} after ${seconds()}`)
  await untilSeen('map')
  const day = await until(DAY, () =>
    [...document.querySelectorAll<HTMLElement>('button')].find((button) =>
      nameOf(button).startsWith(DAY),
    ),
  )
  day.click()
  say(SAID.day)
  await untilSeen('day')
  localStorage.setItem(STAGE, 'stops')
  location.reload()
}

async function walkOnTrip(): Promise<void> {
  // The page starts again here, so that all days are closed.
  await countStops()
  say(SAID.stops)
  localStorage.setItem(STAGE, 'ticket')
  location.assign(BOOKING)
}

async function walkOnBooking(): Promise<void> {
  await openTicket()
  localStorage.setItem(STAGE, 'ready')
  say(SAID.ticket)
}

const PARTS: Readonly<Record<string, () => Promise<void>>> = {
  stops: walkOnTrip,
  ticket: walkOnBooking,
}
const part = PARTS[localStorage.getItem(STAGE) ?? ''] ?? walk
part().catch((error: unknown) => {
  const alerts = [...document.querySelectorAll('[role="alert"]')]
  say(`FAULT ${[String(error), ...alerts.map(nameOf)].join(' | ')}`)
})
