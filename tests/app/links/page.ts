// This page runs in the real WebView of both phones. Only the test adds it.
import { registerPlugin } from '@capacitor/core'

// The driver puts only encrypted answers in this global before it loads the page.
declare const linkReplies: Record<string, unknown>
const steps: string[] = []
const pictures: string[] = []
Object.assign(window, { linkSteps: steps, linkPictures: pictures })
const files = registerPlugin<{
  append(options: { id: string; piece: string }): Promise<void>
}>('TripFiles')
const iphone = location.protocol === 'capacitor:'
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const text = (words: string) => document.body?.innerText.includes(words)
const privateText = /[A-Za-z0-9_-]{43}/
const control = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('button, a')].find(
    (element) =>
      element.getClientRects().length &&
      !element.matches(':disabled, [aria-disabled="true"]') &&
      !element.closest('[inert]') &&
      (element.getAttribute('aria-label') === name ||
        element.innerText.trim() === name),
  )

// Report only fixed names to the driver. Do not turn on console logging for this walk.
async function mark(name: string): Promise<void> {
  // Include the text the phone can photograph and the state it can restore.
  if (
    !name.startsWith('failed-') &&
    name !== 'bad-request' &&
    privateText.test(
      JSON.stringify([
        document.title,
        document.body?.innerText,
        location.href,
        document.referrer,
        history.state,
      ]),
    )
  )
    throw new Error()
  steps.push(name)
  if (iphone) await files.append({ id: 'link-' + name, piece: btoa('ok') })
}

const original = window.fetch.bind(window)
let reads = 0
let badRequest = false
const documentUrl =
  /^https:\/\/firestore\.googleapis\.com\/v1\/projects\/[\w-]+\/databases\/\(default\)\/documents\/shares\/([a-f0-9]{32})(?:\?mask\.fieldPaths=v&mask\.fieldPaths=state)?$/
window.fetch = (input, init) => {
  const raw = input instanceof Request ? input.url : String(input)
  const url = new URL(raw, location.href)
  const request = input instanceof Request ? input : undefined
  const headers = new Headers(init?.headers ?? request?.headers)
  const carriesData =
    privateText.test(raw) ||
    privateText.test(init?.referrer ?? request?.referrer ?? '') ||
    privateText.test(JSON.stringify([...headers])) ||
    !!(init?.body ?? request?.body)
  if (
    url.protocol === location.protocol &&
    url.host === location.host &&
    !carriesData
  )
    return original(input, init)
  const match = documentUrl.exec(raw)
  if (
    match &&
    linkReplies[match[1]] &&
    typeof input === 'string' &&
    !init?.body &&
    !init?.headers &&
    !init?.referrer &&
    (!init?.method || init.method === 'GET')
  ) {
    reads++
    return Promise.resolve(Response.json(linkReplies[match[1]]))
  }
  // No outside request, even when the walk takes a wrong turn.
  badRequest ||= url.hostname === 'firestore.googleapis.com' || carriesData
  return Promise.reject(new Error('No network in the link test.'))
}

let stage = 'cover'
async function until(check: () => unknown): Promise<void> {
  const limit = Date.now() + 120_000
  while (!check()) {
    if (Date.now() > limit || badRequest) throw new Error()
    await sleep(100)
  }
}
async function tap(name: string) {
  await until(() => control(name))
  control(name)!.click()
}

// The phone can still show the old page when its web view has the new one.
async function picture() {
  await sleep(1800)
  await mark(stage)
  const name = 'links-' + stage
  if (!iphone) return until(() => pictures.includes(name))
  const end = Date.now() + 120_000
  while (Date.now() < end) {
    const answer = await fetch(
      '/seen-' + name + '.txt?' + performance.now(),
    ).catch(() => undefined)
    if (answer?.ok && (await answer.text()) === name) return
    await sleep(300)
  }
  throw new Error()
}

async function cover() {
  await until(
    () =>
      text('Someone in your group shared a trip with you.') &&
      control('Open trip'),
  )
  if (
    location.pathname !== '/s' ||
    location.hash ||
    location.search ||
    JSON.stringify(history.state)?.includes('#') ||
    text('A file did not arrive')
  )
    throw new Error()
  if (stage === 'old') await mark(stage)
  else await picture()
  // Include requests from before the test attached to the Android page.
  if (
    stage === 'cover' &&
    (reads ||
      performance
        .getEntriesByType('resource')
        .some((item) => item.name.includes('firestore.googleapis.com')))
  )
    throw new Error()
  await tap('Open trip')
}

async function walk() {
  await mark('page')
  await until(() => document.querySelector('.open-link'))
  await mark('route')
  await cover()
  stage = 'trip'
  await until(() => text('Shared with you') && text('Portugal Sample'))
  const route = location.pathname
  if (!/^\/trips\/shared-[a-f0-9]{32}$/.test(route) || !reads) throw new Error()
  await picture()
  stage = 'settings'
  await tap('Settings')
  await until(() => location.pathname === '/settings')
  await mark(stage)
  stage = 'warm'
  await cover()
  stage = 'form'
  await until(() => text('Shared with you') && location.pathname === route)
  await tap('Trips')
  // The same Add button exists on both pages. Wait for the list before
  // opening its menu, since a page change closes the menu.
  const rows = () => document.querySelectorAll('[data-trip-id^="shared-"]')
  await until(() => location.pathname === '/' && rows().length)
  if (rows().length !== 1) throw new Error()
  await tap('Add. New trip or import')
  await tap('Start a new trip')
  const draft = () =>
    document.querySelector<HTMLInputElement>(
      'input[placeholder="for example Kyoto in winter"]',
    )
  await until(draft)
  const field = draft()!
  field.value = 'Half a thought'
  field.dispatchEvent(new Event('input', { bubbles: true }))
  let alerts = 0
  window.alert = () => {
    alerts++
  }
  await mark('form')
  stage = 'draft'
  await until(() => alerts === 1)
  if (draft()?.value !== 'Half a thought') throw new Error()
  await picture()
  stage = 'waiting'
  await tap('Cancel')
  // The form disables Leave for the second tap of a double tap.
  await until(() => text('Leave without saving?'))
  await tap('Leave')
  await until(() => !draft() && text('A shared trip waits for you.'))
  await picture()
  await tap('Open shared trip')
  stage = 'old'
  await cover()
  stage = 'stopped'
  await until(() => text('The planner stopped this link'))
  if (badRequest || reads < 3 || location.hash) throw new Error()
  await picture()
  stage = 'again'
  await until(
    () =>
      text('Someone in your group shared a trip with you.') &&
      control('Open trip'),
  )
  await mark(stage)
  stage = 'paste'
  const paste = () =>
    document.querySelector<HTMLInputElement>('.open-link input')
  await until(paste)
  const input = paste()!
  if (
    input.type !== 'text' ||
    input.autocomplete !== 'off' ||
    input.getAttribute('autocorrect') !== 'off' ||
    getComputedStyle(input).getPropertyValue('-webkit-text-security') !== 'disc'
  )
    throw new Error()
  input.value = 'Half a link'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await picture()
}
void walk().catch(() => mark(badRequest ? 'bad-request' : 'failed-' + stage))
