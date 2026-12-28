import { createHash } from 'node:crypto'
import type { Page } from 'playwright'
import type { TracePage } from '../../tests/measure/browser.ts'
import { choices, choose, detect, type Trip } from './walk.ts'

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

// Keep words and links in the page. Only a control number and a structural mark leave it.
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
      return [
        {
          index,
          banner: node.matches('.trip-detail__banner--tappable'),
          field: Boolean(field),
          save: /^(save|add|create|done)\b/i.test(name.trim()),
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
  return { screen, targets, actions, ways, unnamed }
}

export async function explore(
  page: Page,
  trial: Trip,
  mode: string,
  stage: (name: string) => void,
) {
  const next = choose(trial.seed)
  const tried = new Set<string>()
  const path: number[] = []
  trial.path = path
  let pageError = false
  let typed = false
  let consent = false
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
    await page.waitForFunction(
      () => {
        const spans = (window as TracePage).finishedSpans
        return (
          spans.some((s) => s.name === 'map.ready') &&
          spans.filter((s) => s.name === 'save').length >= 32
        )
      },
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

  const steps = mode === 'normal' ? 16 : 1
  for (let i = 0; i <= steps; i++) {
    // Allow the transition to settle before looking for a dead end.
    await page.waitForTimeout(350)
    if (mode !== 'normal' && i === steps) {
      const host = page.getByRole('dialog', { name: 'Edit trip', exact: true })
      await host.getByLabel('Name', { exact: true }).waitFor()
      await host.evaluate((element, repaired) => {
        const dialog = document.createElement('div')
        dialog.className = 'explorer-drill'
        dialog.setAttribute('role', 'dialog')
        dialog.setAttribute('aria-label', 'Test the control')
        dialog.style.cssText =
          'position:fixed;top:8px;left:8px;z-index:99999;background:white;padding:12px'
        const button = document.createElement('button')
        button.style.cssText =
          'width:64px;height:44px;background:#bc3426;color:white'
        if (repaired) button.textContent = 'Close'
        dialog.append(button)
        element.append(dialog)
      }, mode === 'repaired')
    }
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
        duration,
        wordsGone,
        consent: consent || question,
      })
    if (trial.fault || i === steps) break
    if (wordsGone && !question) typed = false
    consent = question
    const options = choices(state.actions, typed, mode)
    if (!options.length) break
    const fresh = options.filter(
      (a) => !tried.has(state.screen + '/' + a.index),
    )
    const pool = fresh.length ? fresh : options
    const action = pool[next(pool.length)]
    tried.add(state.screen + '/' + action.index)
    path.push(action.index)
    const control = state.targets.nth(action.index)
    const start = performance.now()
    try {
      if (action.field) {
        await control.fill(marker)
        typed = true
      } else {
        await control.tap()
        if (action.save) consent = true
      }
      await page.waitForFunction(
        () => !document.querySelector('[aria-busy=true]'),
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
