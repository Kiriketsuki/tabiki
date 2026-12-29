import { createHash } from 'node:crypto'
import type { Page } from 'playwright'
import type { TracePage } from '../../tests/measure/browser.ts'
import {
  choices,
  choose,
  detect,
  drillSteps,
  type Fault,
  type Trip,
} from './walk.ts'
import { prepareDrill, tripChanged } from './drill.ts'

const marker = 'Tabiki sample words'
const surfaces =
  '.safe-question:visible, [role=alertdialog]:visible, [role=dialog]:visible, dialog[open]:visible'
const controls = [
  'button',
  '[role=button]',
  '[role=tab]',
  'a[href]',
  'select',
  'textarea',
  'input:not([type=hidden])',
].join(',')
const roles = [
  'button',
  'link',
  'tab',
  'textbox',
  'combobox',
  'checkbox',
  'radio',
  'switch',
] as const

// Never copy a control's text or link. Choose only words that the report knows.
async function inspect(page: Page) {
  const overlay = page.locator(surfaces).last()
  const scope = (await overlay.count()) ? overlay : page.locator('body')
  const targets = scope.locator(controls).filter({ visible: true })
  const actions = await targets.evaluateAll((nodes) =>
    nodes.flatMap((node, index) => {
      if (
        node.closest(
          '[inert], [aria-hidden=true], [aria-disabled=true], :disabled',
        )
      )
        return []
      const box = node.getBoundingClientRect()
      const top = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      )
      if (!top || !node.contains(top)) return []
      if (
        node instanceof HTMLAnchorElement &&
        (node.origin !== location.origin || node.target)
      )
        return []
      const name = node.getAttribute('aria-label') || node.textContent || ''
      if (
        /delete|remove|share|sign in|upload|export|download|purchase|send|open in/i.test(
          name,
        )
      )
        return []
      const field =
        node instanceof HTMLTextAreaElement ||
        (node instanceof HTMLInputElement &&
          node.type === 'text' &&
          node.closest('form, [role=dialog]'))
      if (field && (node.matches('[readonly]') || /search|filter/i.test(name)))
        return []
      if (
        !field &&
        node.matches('input:not([type=checkbox], [type=radio]), select')
      )
        return []
      const banner = node.matches('.trip-detail__banner--tappable')
      const save = /^(save|add|create|done)\b/i.test(name.trim())
      function title() {
        if (banner) return 'Edit trip'
        if (field) return 'Type words'
        const label = [
          'Continue',
          'Cancel',
          'Close',
          'Back',
          'Trips',
          'Add',
          'Settings',
          'Map',
          'Search',
          'Next',
          'Previous',
        ].find((word) =>
          name.trim().toLowerCase().startsWith(word.toLowerCase()),
        )
        if (label) return label
        if (save) return 'Save'
        if (/day/i.test(name)) return 'Open a day'
        if (node.matches('[role=tab]')) return 'Open a tab'
        if (node.matches('a[href]')) return 'Open a link'
        if (node.matches('input')) return 'Change a choice'
        return 'Tap a button'
      }
      return [
        {
          index,
          banner,
          word: title(),
          drill: node.hasAttribute('data-drill'),
          field: Boolean(field),
          save,
          tripSubmit: node.matches('.new-trip-modal__form button[type=submit]'),
        },
      ]
    }),
  )
  const mark = await scope.evaluate((element) => {
    const selected = [...element.querySelectorAll('[role=tab]')].findIndex(
      (n) => n.getAttribute('aria-selected') === 'true',
    )
    return [
      element.tagName,
      element.className,
      selected,
      ...[...element.querySelectorAll('h1,h2,form')].map((n) => n.className),
    ].join('/')
  })
  const screen = createHash('sha256').update(mark).digest('hex').slice(0, 16)
  let unnamed = false
  for (const role of roles) {
    if (
      await scope
        .getByRole(role, { name: '', exact: true })
        .filter({ visible: true })
        .count()
    ) {
      unnamed = true
      break
    }
  }
  const ways = await targets.evaluateAll(
    (nodes) =>
      nodes.filter(
        (n) =>
          !n.closest(
            '[inert], [aria-hidden=true], [aria-disabled=true], :disabled',
          ),
      ).length,
  )
  const overflow = await scope.evaluate(
    (element) =>
      document.documentElement.scrollWidth > innerWidth + 1 ||
      (element !== document.body &&
        element.scrollWidth > element.clientWidth + 1 &&
        /auto|scroll/.test(getComputedStyle(element).overflowX)),
  )
  return { screen, targets, actions, ways, unnamed, overflow }
}

export async function explore(
  page: Page,
  trial: Trip,
  mode: string,
  stage: (name: string) => void,
  fault?: Fault,
) {
  const next = choose(trial.seed)
  const tried = new Set<string>()
  const path: number[] = []
  const words: string[] = []
  trial.path = path
  trial.words = words
  let pageError = false
  let typed = false
  let consent = false
  let submittedTrip = false
  let duration = 0
  page.on('pageerror', () => {
    pageError = true
  })
  page.on('dialog', (dialog) => {
    consent = true
    void dialog.dismiss()
  })
  await page.route('https://**', (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  try {
    await page.goto('/import')
    stage('file')
    await page.locator('input[type=file]').setInputFiles('/work/sample.zip')
    stage('import')
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.waitForURL(/\/trips\/portugal/)
    await page.locator('.trip-detail__banner--tappable').waitFor()
    // The map adds controls while the app saves the 31 routes after the import.
    stage('routes')
    await page.waitForFunction(
      () =>
        (window as TracePage).finishedSpans.filter((s) => s.name === 'save')
          .length >= 32,
      undefined,
      { polling: 100, timeout: 20_000 },
    )
    stage('map')
    await page.waitForFunction(
      () =>
        (window as TracePage).finishedSpans.some((s) => s.name === 'map.ready'),
      undefined,
      { polling: 100, timeout: 20_000 },
    )
  } catch (error) {
    if (!pageError) throw error
    trial.screen = (await inspect(page)).screen
    trial.fault = 'page-error'
    return
  }
  stage('walk')

  const steps = fault ? drillSteps(fault).length : 16
  for (let i = 0; i <= steps; i++) {
    // Allow the transition to settle before looking for a dead end.
    await page.waitForTimeout(350)
    if (fault && i === 1) await prepareDrill(page, fault, mode === 'plant')
    if (fault === 'slow-step' && i === 2) {
      const busy = await page
        .locator('.explorer-drill')
        .getAttribute('aria-busy')
      if (busy !== String(mode === 'plant'))
        throw new Error('Continue did not set the expected state')
    }
    if (mode === 'plant' && i === 2 && fault === 'lost-words') {
      await page.locator('[data-drill]').evaluate((node) => {
        ;(node as HTMLInputElement).value = ''
        node.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    const changed = await tripChanged(
      page,
      mode === 'plant' && i === 2 && fault === 'early-save',
    )
    const state = await inspect(page)
    trial.screen = state.screen
    const wordsGone =
      typed &&
      !(await page.evaluate(
        (words) =>
          [...document.querySelectorAll('input,textarea')].some((n) =>
            (n as HTMLInputElement).value.includes(words),
          ) || document.body.innerText.includes(words),
        marker,
      ))
    const question =
      (await page
        .locator('.safe-question:visible, [role=alertdialog]:visible')
        .count()) > 0
    if (mode === 'normal' || i === steps)
      trial.fault = detect({
        ...state,
        pageError,
        changed,
        submittedTrip,
        duration,
        wordsGone,
        consent: consent || question,
      })
    if (trial.fault || i === steps) break
    if (wordsGone && !question) typed = false
    consent = question
    submittedTrip = false
    const options = choices(state.actions, typed, mode, i)
    if (!options.length) break
    const fresh = options.filter(
      (a) => !tried.has(state.screen + '/' + a.index),
    )
    const pool = fresh.length ? fresh : options
    const action = pool[next(pool.length)]
    tried.add(state.screen + '/' + action.index)
    path.push(action.index)
    words.push(action.word)
    const control = state.targets.nth(action.index)
    const start = performance.now()
    try {
      if (action.field) {
        await control.fill(marker)
        typed = true
      } else {
        await control.tap()
        if (action.save) {
          consent = true
          submittedTrip = action.tripSubmit
        }
      }
      await page.waitForFunction(
        () => !document.querySelector('[aria-busy=true]'),
        undefined,
        { timeout: 8_000 },
      )
    } catch (error) {
      if (
        !(error instanceof Error && error.name === 'TimeoutError') &&
        !pageError
      )
        throw error
    }
    duration = performance.now() - start
    if (
      action.save &&
      consent &&
      typed &&
      (await page.getByText(marker, { exact: true }).first().isVisible())
    )
      typed = false
  }
}
