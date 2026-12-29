import type { Page } from 'playwright'
import type { ISqliteAdapter } from '../../src/shared/db/SqliteAdapter.ts'
import type { Fault } from './walk.ts'

// Compare the fields of the trip form inside the page. Only a yes or no crosses the boundary.
export function tripChanged(page: Page, saved: boolean, plant = false) {
  return page.evaluate(
    async ({ saved, plant }) => {
      const root = document.querySelector('#app') as HTMLElement & {
        __vue_app__: { _context: { provides: Record<symbol, ISqliteAdapter> } }
      }
      const provided = root.__vue_app__._context.provides
      const key = Object.getOwnPropertySymbols(provided).find(
        (s) => s.description === 'db',
      )
      if (!key || location.hostname !== '127.0.0.1')
        throw new Error('No local database')
      const db = provided[key]
      if (plant) {
        const rows = await db.execute('SELECT id, name FROM trips')
        if (rows.length !== 1 || rows[0].name !== 'Portugal Sample')
          throw new Error('This drill needs the sample trip')
        await db.execute('UPDATE trips SET name = ? WHERE id = ?', [
          'Tabiki sample words',
          rows[0].id,
        ])
      }
      const state = window as typeof window & { explorerTrip?: string }
      const current = JSON.stringify(
        await db.execute(
          'SELECT id, name, start_date, end_date, home_currency FROM trips ORDER BY id',
        ),
      )
      if (saved || state.explorerTrip === undefined)
        state.explorerTrip = current
      return state.explorerTrip !== current
    },
    { saved, plant },
  )
}

// Change only the disposable page. The same detector reads both versions of a drill.
export async function prepareDrill(page: Page, fault: Fault, plant: boolean) {
  const host = page.getByRole('dialog', { name: 'Edit trip', exact: true })
  const field = host.getByLabel('Name', { exact: true })
  await field.waitFor()
  if (fault === 'lost-words' || fault === 'early-save') {
    await field.evaluate((node) => node.setAttribute('data-drill', ''))
    return
  }
  // Headless UI treats a tap outside DialogPanel as a request to close the form.
  await host.locator('form').evaluate(
    (element, { fault, plant }) => {
      const panel = document.createElement('div')
      panel.className = 'explorer-drill ' + fault
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-label', 'Sample check')
      panel.style.cssText =
        'position:fixed;top:36%;left:50%;transform:translateX(-50%);width:280px;box-sizing:border-box;z-index:99999;background:#fffdf8;color:#152628;padding:18px;box-shadow:0 6px 30px #0004;border:1px solid #4a6866;overflow-x:auto;font:16px system-ui'
      const text = document.createElement('p')
      text.textContent = 'Sample check'
      text.style.cssText = 'margin:0 0 12px;font-weight:600'
      panel.append(text)
      if (fault === 'overflow' && plant) {
        text.style.width = '160vw'
        text.style.borderBottom = '3px solid #bc3426'
        text.textContent = 'A line that continues beyond the side of the phone'
      }
      if (fault !== 'dead-end' || !plant) {
        const button = document.createElement('button')
        button.type = 'button'
        button.style.cssText =
          'display:block;width:100%;height:44px;background:#bc3426;color:white;font:600 16px system-ui;text-align:center;padding:0;border:0'
        if (fault !== 'missing-name' || !plant) button.textContent = 'Close'
        if (fault === 'slow-step') {
          button.textContent = 'Continue'
          button.setAttribute('data-drill', '')
          button.onclick = () => {
            panel.setAttribute('aria-busy', String(plant))
            text.textContent = plant ? 'Please wait' : 'Ready'
          }
        }
        panel.append(button)
      }
      element.append(panel)
    },
    { fault, plant },
  )
  if (fault === 'page-error' && plant) {
    await Promise.all([
      page.waitForEvent('pageerror'),
      page.evaluate(() => {
        setTimeout(() => {
          throw new Error('Sample page error')
        }, 0)
      }),
    ])
  }
}
