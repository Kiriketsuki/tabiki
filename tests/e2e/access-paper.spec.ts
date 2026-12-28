/** Record each change to the paper on the same trip in both themes. */
import { mkdirSync, writeFileSync } from 'node:fs'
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
test.skip(({browserName})=>browserName!=='chromium','Only one set of pictures.')
const out = 'pictures/paper'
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
const widthChecks=[320,390,565] as const
async function measure(page: Page, name: string) {
  const selected=['trips','new-menu','new-trip','new-stop','edit-trip','calendar','bad-date','plan','day','hours','whole','budget','stop','delete-stop','edit-stop','bookings','file','booking','today','add-today','later','restore','ticket','search','results','place','save-map','test-day','set-test','end-test','notes','longer','today-details','delete-trip','time-or-place','where','text','off-map','locate','compare','filters','settings']
  if(!selected.includes(name))return
  if(['file','ticket'].includes(name))await page.locator('.paper-viewer canvas').first().waitFor({timeout:8000}).catch(()=>{})
  const metrics:Record<string,unknown>={}
  for (const colorScheme of ['light','dark'] as const){
    await page.emulateMedia({colorScheme, reducedMotion:'reduce'})
    await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
    for(const width of widthChecks){
      const height=width===320?568:width===390?844:800
      await page.setViewportSize({width,height})
      for(const scale of [100,200]){
        const file=[name,scale,width,colorScheme].join('-')
        await page.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale)
        await settle(page)
        await settle(page)
        if(name==='place') await page.waitForTimeout(220)
        await page.screenshot({path:out+'/'+file+'.png'})
        metrics[file]=await page.evaluate(()=>{
          const info=(e:HTMLElement)=>{
            const b=e.getBoundingClientRect()
            const style=getComputedStyle(e)
            return [e.tagName,e.id||e.className,e.getAttribute('aria-label')||e.textContent?.trim().replace(/\s+/g,' ').slice(0,24), ...[b.left,b.top,b.right,b.bottom,e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight].map(Math.round),style.overflowY,style.visibility,e.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))]
          }
          const area=document.querySelector('dialog[open],[role=dialog]')??document
          const selector='.paper-window,.today-sheet__body,.paper-body,.paper-actions,.paper-viewer header,.paper-viewer h2,.restore-dialog__body,.map-leaf,[data-map-card],.trip-map-surface__cards,.trip-detail__body,.trip-detail__tabs,.trip-detail__banner,.paper-bar a,.paper-bar button,.paper-window footer button,footer.paper-actions,header h2'
          const items=[...area.querySelectorAll<HTMLElement>(selector)]
          return {focus:document.activeElement?.className,items:items.map(info)}
        })
        keep(name+'-sizes',metrics)
      }
    }
  }
  await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
  await page.setViewportSize(phone.viewport)
  if(['plan','budget','day','trips','calendar','search','results','hours','whole','bookings'].includes(name)){
    await page.emulateMedia({colorScheme:'light',contrast:'more',forcedColors:'active',reducedMotion:'reduce'})
    await settle(page)
    await page.screenshot({path:out+'/'+name+'-forced.png'})
  }
  await page.emulateMedia({colorScheme:'light',contrast:'no-preference',forcedColors:'none',reducedMotion:'reduce'})
  if(name==='search'||name==='results'){
    const panel=page.getByRole('region',{name:'Find a place'})
    const fold=panel.getByText('Stops and ways',{exact:true})
    if(await fold.count())await fold.first().click()
    if(await fold.count())await panel.getByRole('list',{name:'Stops and ways'}).waitFor()
    for(const colorScheme of ['light','dark'] as const){
      await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
      for(const width of widthChecks){
        await page.setViewportSize({width,height:width===320?568:width===390?844:800})
        await settle(page)
        if(await fold.count())await fold.evaluate(e=>e.scrollIntoView({block:'start'}))
        else await panel.evaluate(e=>e.scrollTop=e.scrollHeight)
        await settle(page)
        await page.screenshot({path:out+'/'+name+'-ways-'+width+'-'+colorScheme+'.png'})
      }
    }
    if(await fold.count())await fold.first().click()
    await panel.evaluate(e=>e.scrollTop=0)
    await page.setViewportSize(phone.viewport)
    await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'})
  }
  if(['add-today','later','ticket','restore','place','stop','end-test','longer','set-test','time-or-place','edit-stop','file'].includes(name)){
    const log=[]
    for(const [width,height,scale] of [[320,568,200],[664,320,100]]){
      await page.setViewportSize({width,height})
      await page.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale)
      await settle(page)
      const controls=page.locator('[role=dialog] :is(input,select,textarea,button):enabled:visible,dialog[open] :is(input,select,textarea,button):enabled:visible')
      const count=await controls.count()
      for(let i=0;i<count;i++){
        const item=controls.nth(i)
        if(!await item.count())break
        await item.focus({timeout:1300}).catch(()=>{})
        if(!await item.count())break
        await settle(page)
        if(!await item.count())break
        log.push([width,height,scale,...await item.evaluate(e=>{
          const b=e.getBoundingClientRect()
          const x=Math.max(0,b.left)+Math.max(0,Math.min(innerWidth,b.right)-Math.max(0,b.left))/2
          const y=Math.max(0,b.top)+Math.max(0,Math.min(innerHeight,b.bottom)-Math.max(0,b.top))/2
          return [e.getAttribute('aria-label')||e.id||e.textContent?.trim().slice(0,28),e.contains(document.elementFromPoint(x,y)),...[b.x,b.y,b.width,b.height].map(Math.round),e.scrollWidth,e.clientWidth]
        })])
        if(name==='add-today'&&i===1)await page.screenshot({path:out+'/'+name+'-focus-'+width+'-'+scale+'.png'})
      }
      keep(name+'-focus',log)
    }
    await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
    await page.setViewportSize(phone.viewport)
  }
}
type Check=(name:string,target:Locator)=>Promise<void>
type Group=(page:Page,check:Check)=>Promise<void>
const today=trip+'/today'
const groups:Record<string,Group>={
  'filters':async(p,check)=>{
    await p.goto('/')
    await choose(p,/Filters and years/)
    await check('filters',button(p,/Filters and years/))
  },
  'views':async (p,check)=>{
    await p.goto(trip)
    await choose(p,'By hour')
    await check('hours',p.locator('.plan-hour-column').first())
    await choose(p,'Whole trip')
    await check('whole',p.locator('.plan-trip-overview'))
    await choose(p,'By day')
    await choose(p,'Open all days')
    await check('all',p.locator('.open-day__stops button').last())
  },
  'remove':async (p,check)=>{
    await p.goto(trip)
    await choose(p,/^Edit Portugal/)
    await choose(p,'Delete trip')
    await check('delete-trip',button(p,'Keep trip'))
    await choose(p,'Keep trip')
    await p.getByRole('dialog').getByLabel('Name',{exact:true}).first().fill('Portugal')
    await p.keyboard.press('Escape')
    await check('leave-trip',button(p,'Leave'))
  },
  'where':async (p,check)=>{
    await p.goto('/')
    await choose(p,/New trip or import/)
    await choose(p,'Start a new trip')
    await p.getByLabel('Where to?').fill('Lisbon')
    await check('where',p.getByRole('list',{name:'Places'}))
  },
  'adjust':async (p,check)=>{
    await clock(p,'2027-05-10','12:40')
    await p.goto(today)
    await choose(p,/Metro to the hotel/)
    await check('today-details',button(p,'Add time or place'))
    await choose(p,'Add time or place')
    await check('time-or-place',p.locator('#today-time'))
    await p.reload()
    await use(p.locator('.today-current').filter({hasText:'Lunch at the food market'}))
    await choose(p,'Stay longer')
    await check('longer',button(p,'Save new times'))
  },
  'notes':async (p,check)=>{
    await p.goto(today)
    await choose(p,'Notes for today')
    await check('notes',p.getByRole('dialog',{name:'Notes for today'}))
    await escape(p)
    await use(p.locator('.today-row').first())
    await check('today-row',p.getByRole('dialog'))
  },
  'settings-day':async (p,check)=>{
    await p.goto('/settings')
    await choose(p,'Choose a day')
    await check('set-test',button(p,'Start the test'))
  },
  'pick-stops':async(p,check)=>{
    await p.goto(booking(flight))
    await choose(p,'Edit')
    await choose(p,'Choose stops')
    await check('choose-stops',p.getByRole('checkbox',{name:/^Add/}).first())
    await p.getByLabel('Name',{exact:true}).first().fill('Flight to Portugal')
    await choose(p,'Cancel')
    await check('leave-booking',p.getByRole('group',{name:'Leave without saving?'}))
  },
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
    await choose(p,/New trip or import/)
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
    await p.goto('/import')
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
    await choose(p,/Delete all trips|Delete everything/)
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
    await use(p.locator('.today-row').first())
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
  if(!['views','plan','settings','today','test'].includes(name))continue
  test('survey '+name,async({page})=>{
    page.setDefaultTimeout(15_000)
    if(['off-map','public','slow'].includes(name))await stubNetwork(page)
    else if(name==='adjust')await fillPhone(page,{missingTime:true})
    else if(['import','ticket','test'].includes(name)){
      await stubNetwork(page)
      await importSample(page)
      if(name==='ticket') {
        await page.goto(booking(flight))
        await page.locator('input[accept*=".pdf"]').setInputFiles('tests/fixtures/ticket.pdf')
        await button(page,/Open ticket/).waitFor()
      }
    }else await fillPhone(page)
    if(name!=='import')await clock(page,'2027-05-13','13:30')
    try{
      await visit(page,async (label,target)=>{
        await target.waitFor()
        await measure(page,label)
      })
    }catch (error){
      keep(name+'-error',String(error).slice(0,700))
      keep(name+'-error-tree',await page.locator('body').ariaSnapshot())
      throw error
    }
  })
}
