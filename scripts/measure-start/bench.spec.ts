import { test, expect } from '@playwright/test'
import { stubNetwork, importSample } from '../../tests/helpers/real-database'
function instrument() {
  const w = window as any
  w.reset = (stage = 'app') => {
    w.__bench = {
      stage,
      started: stage === 'app' ? 0 : performance.now(),
      sql: [],
      locks: [],
      active: 0,
      last: performance.now(),
      asyncMs: 0,
      lookups: [],
      writes: 0,
      visible: null,
    }
  }
  w.reset()
  new MutationObserver(() => {
    const p = w.__bench
    if (p.visible !== null) return
    const ready =
      p.stage === 'app'
        ? document.querySelector('.field-journal__row-name')
        : p.stage === 'trip'
          ? document.querySelector('.day-list__entry')
          : p.stage === 'booking' || p.stage === 'save'
            ? [...document.querySelectorAll('button')].find(
                (b) =>
                  b.textContent.trim() === 'Edit' &&
                  document.querySelector('h1')?.textContent.includes('Flight'),
              )
            : null
    if (ready) p.visible = performance.now()
  }).observe(document, { subtree: true, childList: true, characterData: true })
  for (const op of ['get', 'getAll', 'getKey', 'getAllKeys', 'put', 'delete']) {
    const fn = IDBObjectStore.prototype[op]
    IDBObjectStore.prototype[op] = function (...args) {
      if (this.name !== 'blocks') return fn.apply(this, args)
      const p = w.__bench
      if (op === 'put' || op === 'delete') {
        p.writes++
        return fn.apply(this, args)
      }
      const start = performance.now()
      const r = fn.apply(this, args)
      const k = args[0]
      r.addEventListener('success', () => {
        const ms = performance.now() - start
        const rows = Array.isArray(r.result) ? r.result : [r.result]
        const keys = rows.filter(Boolean).map((b) => b.path + ':' + b.offset)
        p.lookups.push({
          op,
          keys,
          ms,
          path: k?.lower?.[0],
          offset: k?.lower?.[1],
          len: rows.reduce((a, b) => a + (b?.data?.byteLength ?? 0), 0),
        })
      })
      return r
    }
  }
}
test('sample database', async ({ page, browserName }) => {
  page.on('pageerror', (e) =>
    console.log('page error', e.message.slice(0, 120)),
  )
  await stubNetwork(page)
  await page.addInitScript(instrument)
  const idle = async (delay = 180) =>
    page.waitForFunction(
      (delay) => {
        const p = (window as any).__bench
        return !p.active && performance.now() - p.last > delay
      },
      delay,
      { timeout: 60000 },
    )
  const result = async (round) => {
    await idle()
    const p = await page.evaluate(() => (window as any).__bench)
    expect(p.stage).toBeTruthy()
    expect(p.sql.length).toBeGreaterThan(0)
    expect(p.lookups.length).toBeGreaterThan(0)
    expect(p.visible).not.toBeNull()
    const keys = p.lookups.flatMap((l) => l.keys)
    const n = p.lookups.length
    const read = p.lookups.reduce((s, l) => s + l.ms, 0)
    const sql = p.sql.reduce((s, l) => s + l.ms, 0)
    const vfs = p.sql.reduce((s, l) => s + l.asyncMs, 0)
    const occupied = p.last - p.started
    const out = {
      round,
      browserName,
      stage: p.stage,
      visible: p.visible && p.visible - p.started,
      last: occupied,
      queries: p.sql.length,
      sqlite: sql - vfs,
      sql,
      vfs,
      locks: p.locks.length,
      lockMs: p.locks.reduce((a, b) => a + b, 0),
      requests: n,
      reads: keys.length,
      repeat: keys.length - new Set(keys).size,
      misses: p.lookups.filter((l) => !l.keys.length).length,
      head: keys.filter((s) => s === '/trkip.db:0').length,
      lastBlock: p.lookups.filter(
        (l) => l.path === '/trkip.db' && l.offset === null,
      ).length,
      read,
      avg: read / n,
      bytes: p.lookups.reduce((a, b) => a + b.len, 0),
      writes: p.writes,
    }
    console.log(
      'MEASURE ' +
        JSON.stringify(out, (k, v) =>
          typeof v === 'number' ? Math.round(v * 100) / 100 : v,
        ),
    )
    if (round === 1)
      console.log(
        'SQL ' + p.stage + ' ' + JSON.stringify(p.sql.map((x) => x.op)),
      )
  }
  const tap = async (stage, loc) => {
    await loc.evaluate(
      (el, stage) =>
        el.addEventListener('click', () => (window as any).reset(stage), {
          once: true,
          capture: true,
        }),
      stage,
    )
    await loc.tap()
  }
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  await importSample(page)
  await expect(page.locator('.day-list__entry').first()).toBeVisible()
  await idle(1100)
  const size = await page.evaluate(
    async () =>
      new Promise((ok, no) => {
        const r = indexedDB.open('tabiki-vfs')
        r.onsuccess = () => {
          const db = r.result
          const q = db.transaction('blocks').objectStore('blocks').getAll()
          q.onsuccess = () => {
            ok({
              blocks: q.result.length,
              bytes: q.result.reduce((s, b) => s + b.data.byteLength, 0),
            })
            db.close()
          }
          q.onerror = no
        }
      }),
  )
  console.log('SIZE ' + JSON.stringify(size))
  for (let round = 1; round <= Number(process.env.ROUNDS || 3); round++) {
    await page.goto('/')
    const card = page
      .locator('.field-journal__row-name')
      .filter({ hasText: 'Portugal Sample' })
      .first()
    await expect(card).toBeVisible()
    await result(round)
    if (process.env.STARTUP_ONLY === '1') continue
    await tap('trip', card)
    await expect(page.locator('.day-list__entry').first()).toBeVisible()
    await result(round)
    await page.locator('#sheet-tab-bookings').tap()
    const flight = page
      .locator('.bookings-tab__row')
      .filter({ hasText: 'Flight' })
      .first()
    await expect(flight).toBeVisible()
    await idle()
    await tap('booking', flight)
    await expect(button('Edit')).toBeVisible()
    await result(round)
    await button('Edit').tap()
    await page
      .getByLabel(/^(Display Name|Name)$/)
      .fill('Flight to Lisbon ' + round)
    await idle()
    await tap('save', page.getByRole('button', { name: /^Save booking$/i }))
    await expect(button('Edit')).toBeVisible()
    await result(round)
  }
})
