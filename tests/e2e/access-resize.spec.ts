import { expect, test, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { twoCodes } from '@test/helpers/import-values'
import {
  importSample,
  previewSample,
  stubNetwork,
} from '@test/helpers/real-database'

test.use({ viewport: { width: 390, height: 664 }, serviceWorkers: 'block' })
test.beforeEach(({ page }) => stubNetwork(page))

const resizeNotice =
  'ResizeObserver loop completed with undelivered notifications.'

async function openStopOnDayEight(page: Page, date: string) {
  const { backup, sql } = await sampleDevice()
  sql
    .prepare(
      "UPDATE days SET date=? WHERE trip_id='portugal-sample' AND day_number=1",
    )
    .run(date)
  const bytes = await backup.create()
  sql.close()
  await page.clock.setFixedTime(new Date('2027-05-11T10:00:00Z'))
  await page.goto('/settings')
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(bytes),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  const errors: string[] = []
  let expanding = false
  let notices = 0
  page.on('pageerror', (error) => {
    if (expanding && error.message === resizeNotice) notices++
    else errors.push(error.message)
  })
  await page.goto('/trips/portugal-sample')
  await expect(page.locator('.day-list [aria-current="date"]')).toContainText(
    'Day 2',
  )
  expanding = true
  await page
    .getByRole('button', { name: 'Open all days' })
    .click({ timeout: 15_000 })
  await page.getByRole('button', { name: /Metro to the hotel/ }).click()
  expanding = false
  const stop = page.getByRole('dialog')
  await expect(stop).toContainText('Metro to the hotel')
  await expect(stop).toContainText('Day 8')
  expect(errors).toEqual([])
  return notices
}


const watch = () => {
  const recent: string[] = []
  const problems: string[] = []
  Object.assign(window, { problems })
  const Resize = window.ResizeObserver
  window.ResizeObserver = class extends Resize {
    constructor(fn: ResizeObserverCallback) {
      super((events, observer) => {
        const names = events.map(row => (row.target.getAttribute('class')?.split(' ')[0]||row.target.tagName) + '=' + Math.round(row.contentRect.height))
        recent.push(...new Set(names))
        if (recent.length > 7) recent.splice(0, recent.length-7)
        fn(events, observer)
      })
    }
  }
  window.addEventListener('error', e => {
    if(e.message.includes('ResizeObserver loop')) problems.push(recent.join('/'))
  })
}
for (let i=0;i<12;++i) {
  for (const [name,port] of (i%2 ? [['app',4173],['main',4174]] : [['main',4174],['app',4173]])) {
    test.describe('check '+name+' on pass '+i,()=>{
      test.use({baseURL:'http://127.0.0.1:'+port})
      test('read Day 8 with and without the date',async({browser,page})=>{
        const dated = await browser.newPage()
        const read = async (p: Page, date: string) => {
          if(i>=6) await p.addInitScript(watch)
          const total = await openStopOnDayEight(p,date)
          const url=new URL(p.url())
          expect(url.port).toBe(String(port))
          const seen=i>=6?(await p.evaluate(()=> (window as unknown as {problems:string[]}).problems)):[]
          if (seen.length) console.log('SEEN',name,i,date||'empty',seen.join(' + '))
          return total
        }
        let yes
        try {
          await stubNetwork(dated)
          yes=await read(dated,'2027-05-17')
        } finally { await dated.close() }
        const empty=await read(page,'')
        console.log('PAIR',name,i,yes,empty)
      })
    })
  }
}
