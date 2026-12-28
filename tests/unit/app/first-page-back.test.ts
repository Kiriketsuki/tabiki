import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'
import { closeBeforeLeavingTabiki } from '@/app/first-page-back'

/** The watchers that wait. Android tells the last one. */
let waiting: { onclose: (() => void) | null }[] = []
class FakeWatcher {
  onclose: (() => void) | null = null
  constructor() {
    waiting.push(this)
  }
  destroy(): void {
    waiting = waiting.filter((one) => one !== this)
  }
}
/** The back button of Android. It gives false when Tabiki would go away. */
function pressBack(): boolean {
  const last = waiting.pop()
  last?.onclose?.()
  return last !== undefined
}

/** The app never stops to look, but one test must not see the page of the next one. */
const observers: MutationObserver[] = []
class StoppedObserver extends MutationObserver {
  constructor(work: MutationCallback) {
    super(work)
    observers.push(this)
  }
}

const settled = () => new Promise((done) => setTimeout(done, 5))
const closeOne = ({ key }: KeyboardEvent) => {
  if (key === 'Escape')
    [...document.querySelectorAll('[role="dialog"]')].at(-1)?.remove()
}
const open = async () => {
  document.body.insertAdjacentHTML('beforeend', '<div role="dialog"></div>')
  await settled()
}
const start = (back: string | null, agent = 'Android 14') => {
  vi.stubGlobal('CloseWatcher', FakeWatcher)
  vi.stubGlobal('MutationObserver', StoppedObserver)
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent)
  const history = { state: { back } }
  closeBeforeLeavingTabiki({ options: { history } } as unknown as Router)
}

beforeEach(() => {
  waiting = []
  window.addEventListener('keydown', closeOne)
})
afterEach(() => {
  observers.splice(0).forEach((observer) => observer.disconnect())
  window.removeEventListener('keydown', closeOne)
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('closes each window of the first page before Tabiki goes away', async () => {
  start(null)
  expect(pressBack()).toBe(false)
  await open()
  await open()
  for (const left of [1, 0]) {
    expect(pressBack()).toBe(true)
    await settled()
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(left)
  }
  expect(pressBack()).toBe(false)
})

it('keeps a busy window, also after a second press', async () => {
  start(null)
  await open()
  window.removeEventListener('keydown', closeOne)
  for (let press = 0; press < 2; press++) {
    expect(pressBack()).toBe(true)
    await settled()
  }
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
})

it('stops to wait when the window closes with its own button', async () => {
  start(null)
  await open()
  document.body.innerHTML = ''
  await settled()
  expect(waiting).toHaveLength(0)
})

it.each([
  ['a page before it', '/', undefined],
  ['a keyboard', null, 'Windows NT 10.0'],
])('leaves the step to the router with %s', async (_name, back, agent) => {
  start(back, agent)
  await open()
  expect(waiting).toHaveLength(0)
})
