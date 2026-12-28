/** A one-time survey of the Portugal trip before the repairs. */
import { mkdirSync, writeFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { test, expect, type Page, type Locator } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { booking, fillPhone, flight, phone, restore, trip } from '@test/helpers/filled-trip'
import { previewSample, stubNetwork, importSample } from '@test/helpers/real-database'
import { PLACE_SERVER } from '@test/helpers/place-server'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { instantAt } from '@/shared/clock'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ timeout: 540_000, retries: 0 })
const out = 'pictures/access'
mkdirSync(out, { recursive: true })
function keep(name: string, data: unknown) {
  writeFileSync(out + '/' + name + '.json', JSON.stringify(data, null, 2))
}
const clock = (page: Page, date: string, time: string) =>
  page.clock.setFixedTime(instantAt(date, time, 'Europe/Lisbon'))
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', {name, exact: typeof name === 'string'}).first()
const use = (target: Locator) => target.press('Enter')
const choose = (page:Page, name: string | RegExp) => use(button(page, name))
const escape = async (page: Page) => {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    for(const a of document.getAnimations()) if(a instanceof CSSTransition) a.finish()
  })
}
async function shape(page:Page) {
  await settle(page)
  return page.evaluate(() => {
    const base = document.querySelector('dialog[open], [role=dialog]') ?? document.body
    const parts = [...base.querySelectorAll<HTMLElement>('button,a,select,input,textarea,main,header,footer,nav,section,form,[role=tabpanel],.paper-body,h1,h2,p,li,small,summary,.paper-actions')]
      .filter(e => e.offsetWidth && e.offsetHeight && !e.closest('[hidden],[inert],[aria-hidden=true]') && !e.classList.contains('sr-only') && getComputedStyle(e).visibility !== 'hidden')
    const name = (e:HTMLElement) => [e.nodeName,e.id || e.classList[0],(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0,55)].join(' ')
    const wide = parts.filter(e=> {
      const box=e.getBoundingClientRect()
      return box.left < -2 || box.right > innerWidth + 2 || (!e.matches('input,textarea,select') && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0)
    }).map(e=>[name(e),e.clientWidth,e.scrollWidth,Math.round(e.getBoundingClientRect().x)])
    const bar = [...base.querySelectorAll<HTMLElement>('nav[aria-label="Main navigation"] > :is(button,a)')].filter(e=>e.offsetWidth)
    const covered = bar.filter(e=>{
      const box=e.getBoundingClientRect()
      return box.top<0||box.bottom>innerHeight+1||!e.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2))
    }).map(name)
    const body = base.querySelector<HTMLElement>('.paper-body,[role=tabpanel],main')
    return {size:[innerWidth,innerHeight,getComputedStyle(document.documentElement).fontSize],wide:wide.slice(0,20),covered,bar:bar.map(name),body:body?.clientHeight, running:document.getAnimations().filter(a=> a.playState==='running').map(a=>[a.constructor.name,a.effect?.getTiming().duration]), contrast:matchMedia('(prefers-contrast: more)').matches,forced:matchMedia('(forced-colors: active)').matches}
  })
}
const tree = (page:Page) => page.locator('body').ariaSnapshot()
async function measure(page:Page,name:string) {
  await settle(page)
  keep(name+'-tree',await tree(page))
  const report: Record<string,unknown>={}
  if (test.info().project.name === 'chromium') {
    const dev = await page.context().newCDPSession(page)
    const {nodes}=await dev.send('Accessibility.getFullAXTree')
    keep(name+'-ax',nodes.filter(n=>!n.ignored && n.role?.value!=='InlineTextBox').map(n=>[n.role?.value,n.name?.value,n.description?.value,n.value?.value,n.properties?.filter(p=>['live','atomic','focused','invalid','selected','expanded','checked','pressed','level','modal'].includes(p.name)).map(p=>[p.name,p.value.value])]))
    await dev.detach()
  }
  for(const colorScheme of ['light','dark'] as const) {
    await page.emulateMedia({colorScheme, reducedMotion:'reduce'})
    if(name!=='privacy') await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
    await settle(page)
    const {violations,incomplete} = await new AxeBuilder({ page }).analyze()
    report[colorScheme] = {
      violations:violations.map(v=>({id:v.id,impact:v.impact,tags:v.tags,places:v.nodes.slice(0,10).map(n=>[n.target,n.failureSummary])})),
      incomplete:incomplete.map(v=>[v.id,v.nodes.length]),
      shape:await shape(page)
    }
    keep(name,report)
    console.log(name,colorScheme,violations.map(v=>v.id).join(','))
  }
  for (const [width,height,scale] of [[320,568,100],[320,568,200],[664,320,100],[717,800,100],[1024,768,100]]) {
    await page.setViewportSize({width,height})
    await page.evaluate(size=>document.documentElement.style.fontSize=size+'%',scale)
    report[width+'-'+scale]=await shape(page)
    if(width===320 && scale===200)await page.screenshot({path:out+'/'+name+'-large.png'})
  }
  await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
  await page.setViewportSize(phone.viewport)
  await page.emulateMedia({contrast:'more',colorScheme:'light',reducedMotion:'reduce'})
  report.more = await shape(page)
  if(test.info().project.name==='chromium'){
    await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'})
    report.forced = await shape(page)
    await page.screenshot({path:out+'/'+name+'-forced.png'})
  }
  await page.emulateMedia({colorScheme:'light',contrast:'no-preference',forcedColors:'none',reducedMotion:'reduce'})
  report.focus=await page.evaluate(()=>[document.activeElement?.tagName,document.activeElement?.className,document.activeElement?.closest('dialog,[role=dialog]')!==null])
  keep(name,report)
}
type Check=(name:string,target:Locator)=>Promise<void>
type Group=(page:Page,check:Check)=>Promise<void>
const today=trip+'/today'
const groups:Record<string,Group>={
  'public':async (p,check)=>{
    await p.goto('/')
    await check('empty',p.getByText('No trips yet',{exact:false}).first())
    await p.goto('/privacy.html')
    await check('privacy',p.locator('h1'))
    await p.goto('/s')
    await check('link',p.getByRole('heading',{level:1}))
    await p.goto('/open-file')
    await check('open-file',p.getByRole('heading',{level:1}))
    await p.goto('/trips/unknown')
    await check('missing',p.getByRole('link',{name:'See all trips'}))
  },
  'library':async (p,check)=>{
    await p.goto('/')
    await check('trips',p.locator('.field-journal__row').first())
    await choose(p,'New trip or import')
    await check('new-menu',button(p,'Start a new trip'))
    await choose(p,'Start a new trip')
    await check('new-trip',p.getByRole('dialog'))
    await p.evaluate(()=>window.dispatchEvent(new Event('tabiki:storage-full')))
    await check('full',p.getByRole('dialog',{name:'This phone is full'}))
  },
  'dates':async (p,check)=>{
    await p.goto(trip)
    await choose(p,/^Edit Portugal/)
    await check('edit-trip',p.locator('#trip-start'))
    await choose(p,'Open the calendar for End')
    await check('calendar',p.getByTestId('date-field-panel'))
    await p.keyboard.press('Escape')
    await p.locator('#trip-end').fill('wrong')
    await choose(p,'Save')
    await check('bad-date',p.locator('#trip-end[aria-invalid=true]'))
  },
  'plan':async(p,check)=>{
    await clock(p,'2027-05-01','09:00')
    await p.goto(trip)
    await check('plan',button(p,'Open all days'))
    await choose(p,/^Day 1 Mon/)
    await check('day',p.locator('.open-day__stops button').first())
    await use(p.locator('.open-day__rename').first())
    await check('day-words',p.getByRole('dialog'))
    await escape(p)
    await choose(p,'Add stop')
    await check('new-stop',p.getByRole('dialog',{name:'New stop'}))
  },
  'stop':async(p,check)=>{
    await p.goto(trip)
    await use(p.locator('.open-day__stops button').first())
    await check('stop',button(p,'Edit'))
    await choose(p,'Delete')
    await check('delete-stop',button(p,'Keep stop'))
    await choose(p,'Keep stop')
    await choose(p,'Edit')
    await check('edit-stop',p.locator('#stop-name'))
    await p.locator('#stop-name').fill('Portugal')
    await p.keyboard.press('Escape')
    await check('leave',p.getByRole('group',{name:'Leave without saving?'}))
  },
  'booking':async (p,check)=>{
    await p.goto(trip+'?sheet=bookings')
    await check('bookings',p.locator('.bookings-tab__row').first())
    await p.goto(booking(flight))
    await check('booking',button(p,/^Open ticket/))
    await choose(p,/^Open ticket/)
    await check('file',p.getByRole('dialog').getByRole('button',{name:'Close'}))
    await escape(p)
    await choose(p,'Edit')
    await check('edit-booking',button(p,'Save booking'))
    await p.goto(booking('new'))
    await check('new-booking',button(p,/^Save/))
    await p.goto(booking('missing'))
    await check('no-booking',p.getByRole('heading',{name:'Booking not found'}))
  },
  'budget':async(p,check)=>{
    await p.goto(trip+'?sheet=budget')
    await check('budget',button(p,'Change'))
    await choose(p,'Change')
    await check('budget-form',button(p,'Save budget'))
  },
  'import':async(p,check)=>{
    await p.goto('/import')
    await check('import',p.locator('input[type=file]').first().locator('..'))
    await button(p,'Text').click()
    await check('text',p.locator('textarea').first())
    await previewSample(p,(_n,t)=>t.replaceAll('Arrive in Lisbon','Land in Lisbon'))
    await check('preview',button(p,'Import'))
    await choose(p,'Import')
    await check('compare',button(p,'Save this trip'))
  },
  'settings':async(p,check)=>{
    await p.goto('/settings')
    await check('settings',button(p,'Restore'))
    await choose(p,'Delete all trips')
    await check('delete-all',button(p,'Keep my trips'))
    await choose(p,'Keep my trips')
    const {backup,sql}=await sampleDevice()
    try { await restore(p,Buffer.from(await backup.create())) } finally {sql.close()}
    await check('restore',p.getByRole('dialog'))
  },
  'today':async (p,check)=>{
    await p.goto(today)
    await check('today',button(p,'Later'))
    await choose(p,'Later')
    await check('later',button(p,'Save new times'))
    await escape(p)
    await choose(p,'Add a stop')
    await check('add-today',p.getByRole('dialog'))
    await escape(p)
    await use(p.locator('.today-current,.today-next button[aria-haspopup=dialog],.today-row').first())
    await check('today-stop',p.getByRole('dialog'))
  },
  'ticket':async(p,check)=>{
    await clock(p,'2027-05-10','08:30')
    await p.goto(today)
    await check('flight',p.locator('.today-next'))
    await choose(p,'Open the ticket')
    await check('ticket',p.getByRole('dialog'))
  },
  'test':async(p,check)=>{
    await clock(p,'2027-12-01','09:00')
    await p.goto(trip)
    await choose(p,/^Try the Today screen/)
    await check('test-day',p.getByRole('region',{name:'Test day'}))
    await choose(p,'Change')
    await check('choose-test',p.getByRole('dialog'))
    await escape(p)
    await choose(p,'Later')
    await choose(p,'Save new times')
    await choose(p,'End')
    await check('end-test',p.getByRole('dialog'))
  },
  'share':async(p,check)=>{
    await p.goto(trip+'/share')
    await check('share',p.getByRole('heading',{level:1}))
    await p.context().setOffline(true)
    await check('offline',p.getByText(/No signal/).first())
    await p.context().setOffline(false)
  },
  'search':async(p,check)=>{
    await p.route(PLACE_SERVER,route=>route.fulfill({json:{elements:[{type:'node',id:1,lat:38.77,lon:-9.13,tags:{name:'Lisbon Airport',tourism:'museum'}}]}}))
    await p.goto(trip)
    await choose(p,'Find a place')
    const tools=p.getByRole('region',{name:'Find a place'})
    await check('search',tools)
    await tools.getByTestId('map-layer-control-category').selectOption('sights')
    await choose(p,'Search')
    const place=tools.getByRole('button',{name:/Lisbon Airport/})
    await check('results',place)
    await use(place)
    await check('place',p.getByTestId('pin-bottom-sheet'))
  },
  'save-map':async(p,check)=>{
    await p.goto(trip)
    await choose(p,'Find a place')
    await choose(p,'Save map')
    await check('save-map',p.getByRole('dialog'))
  },
  'off-map':async(p,check)=>{
    const sample=sampleTrip()
    await installSeededDb(p,seedOf({...sample,items:sample.items.map(i=> ['arrive-lisbon','tram-ride'].includes(i.id)?{...i,location:{name:i.name}}:i)}))
    await p.goto(trip)
    await choose(p,/not on the map/)
    await check('off-map',p.getByRole('dialog'))
    await choose(p,/Arrive in Lisbon/)
    await check('locate',button(p,'Take the middle of the map'))
  },
}
for(const [name,visit] of Object.entries(groups)){
  if(!['public','plan','import','off-map','share','test','booking'].includes(name))continue
  test('survey '+name,async({page})=>{
    page.setDefaultTimeout(15_000)
    if(['off-map','public'].includes(name))await stubNetwork(page)
    else if(['import','ticket','test'].includes(name)){
      await stubNetwork(page)
      await importSample(page)
      if(name==='ticket') {
        await page.goto(booking(flight))
        await page.locator('input[accept*=".pdf"]').setInputFiles('tests/fixtures/ticket.pdf')
        await button(page,/Open ticket/).waitFor()
      }
    }else await fillPhone(page)
    await clock(page,'2027-05-13','13:30')
    try{
      await visit(page,async (label,target)=>{
        await target.waitFor()
        await measure(page,label)
      })
    }catch (error){
      keep(name+'-error',String(error).slice(0,700))
      keep(name+'-error-tree',await tree(page))
      throw error
    }
  })
}
