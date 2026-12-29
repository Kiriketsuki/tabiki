/** Check the remaining pages with the same build and the same browser. */
import { mkdirSync, writeFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { test, expect, type Page, type Locator } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { booking, fillPhone, flight, phone, restore, trip } from '@test/helpers/filled-trip'
import { failFrame } from '@test/helpers/fail-frame'
import { twoCodes } from '@test/helpers/import-values'
import { previewSample, stubNetwork, importSample } from '@test/helpers/real-database'
import { PLACE_SERVER } from '@test/helpers/place-server'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { instantAt } from '@/shared/clock'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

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
    for(const n of document.querySelectorAll('body *'))if(n.firstChild)void getComputedStyle(n).color
  })
}

async function observe(p:Page) {
  return p.evaluateHandle(()=>{
    const selector='[role=status],[role=alert],[aria-live=polite],[aria-live=assertive]'
    const log:string[][]=[]
    const known=new Set<Element>(document.querySelectorAll(selector))
    const messages=new Map<Element,string>()
    new MutationObserver(()=>{
      for(const item of document.querySelectorAll(selector)){
        const text=(item.textContent??'').trim().replace(/\s+/g,' ').slice(0,140)
        if(text&&messages.get(item)!==text)log.push([known.has(item)?'updated':'new',item.getAttribute('role')??item.getAttribute('aria-live')??'',text])
        known.add(item)
        messages.set(item,text)
      }
    }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['role','aria-live']})
    return log
  })
}
type Check=(name:string,target:Locator)=>Promise<void>
type Group=(page:Page,check:Check)=>Promise<void>
const today=trip+'/today'
const mapWindow=(kind:'route'|'point'):Group=>async(p,check)=>{
  await clock(p,'2027-05-01','09:00')
  await p.goto(trip)
  const slider=p.getByRole('slider',{name:'Drag to change the height'})
  await slider.press('ArrowDown')
  await slider.press('ArrowDown')
  await p.waitForFunction(()=> {
    const app=document.querySelector('#app') as unknown as {__vue_app__:{config:{globalProperties:{$pinia:{_s:Map<string,{map?:import('maplibre-gl').Map}>}}}}}
    const map=app?.__vue_app__?.config.globalProperties.$pinia?._s.get('map-core')?.map
    return !!map?.getLayer('itinerary-markers-pin')&&!!map.getLayer('trkip-route-threads-active-solid')
  },undefined,{timeout:20_000})
  const map=await p.evaluateHandle(()=>{
    const app=document.querySelector('#app') as unknown as {__vue_app__:{config:{globalProperties:{$pinia:{_s:Map<string,{map:import('maplibre-gl').Map}>}}}}}
    return app.__vue_app__.config.globalProperties.$pinia._s.get('map-core')!.map
  })
  const target:[number,number]=kind==='point'?[-9.1371,38.7131]:[-9.1415,38.71005]
  if(kind==='point'){
    await map.evaluate(m=>{m.jumpTo({center:[-9.1371,38.7131],zoom:8.7})})
    await p.waitForTimeout(550)
    const groups=await map.evaluate(m=>m.queryRenderedFeatures({layers:['itinerary-markers-clusters']}).map(f=>({text:f.properties.point_count,overflow:f.properties.overflowCount})))
    keep('displayed-groups-events',groups)
  }
  await map.evaluate((m,center)=>{m.jumpTo({center,zoom:14.7})},target)
  const hitLayer=kind==='route'?'trkip-route-threads-pointer':'itinerary-markers-pin-anchor'
  await expect.poll(()=>map.evaluate((m,{pt,id})=>m.queryRenderedFeatures(m.project(pt)).some(f=>f.layer.id===id),{pt:target,id:hitLayer}),{timeout:16000}).toBe(true)
  const hit=await map.evaluate((m,point)=>{
    const pt=m.project(point)
    const box=m.getCanvas().getBoundingClientRect()
    return {x:box.left+pt.x,y:box.top+pt.y,layers:m.queryRenderedFeatures(pt).map(f=>[f.layer.id,f.properties.itemId,f.properties.from_item_id,f.properties.to_item_id])}
  },target)
  keep(kind+'-events',hit)
  await p.mouse.click(hit.x,hit.y)
  const card=kind==='route'?p.getByTestId('route-card'):p.getByTestId('pin-bottom-sheet')
  await check(kind,card)
  await p.keyboard.press('Escape')
  await expect(card).toHaveCount(0)
}
async function readyToday(p:Page){
  await p.locator('.today-next').waitFor()
  // The bar keeps its first answer on an open page. Open it with the trip date on file.
  await p.waitForFunction(()=>localStorage.getItem('tabiki:coming-trips')?.includes('portugal-sample'))
  await p.reload()
  await p.locator('nav a[aria-label="Today"]').waitFor()
  await p.locator('.today-next').waitFor()
}
async function mapReady(p:Page){
  await p.waitForFunction(()=>{
    const app=document.querySelector('#app') as unknown as {__vue_app__:{config:{globalProperties:{$pinia:{_s:Map<string,{map?:import('maplibre-gl').Map}>}}}}}
    const map=app?.__vue_app__?.config.globalProperties.$pinia?._s.get('map-core')?.map
    return !!map?.getLayer('itinerary-markers-pin') && !map.isMoving()
  })
  await p.waitForTimeout(750)
  await settle(p)
}
async function arrive(page:Page, kind='file'){
  await page.evaluate(k=>window.dispatchEvent(new Event('sample-'+k)), kind)
}

// The same phone bridge and two short sample notices as the licence scenario.
const partName='androidx.versionedparcelable:versionedparcelable'
async function appSettings(page:Page,missing=false){
  await stubNetwork(page)
  await installSeededDb(page,seedOf(sampleTrip()))
  await page.goto('/')
  const settings=page.getByRole('link',{name:'Settings'})
  await settings.waitFor()
  await page.evaluate(()=>{
    Object.assign(window,{
      androidBridge:{},
      Capacitor:{
        isNativePlatform:()=>true,
        PluginHeaders:[{name:'PhoneBackup',methods:[{name:'state',rtype:'promise'}]}],
        nativePromise:()=>Promise.resolve({wasRestored:false,copy:'possible'})
      }
    })
  })
  for(const name of ['web','native']){
    await page.route('**/'+name+'-licences.json',route=>{
      if(missing&&name==='native')return route.fulfill({status:404,body:''})
      return route.fulfill({json:{
        parts:[{name:name==='web'?'web':partName,version:'1.2.3',licence:'MIT',text:0}],
        texts:['Full text for '+name+'\nA line with a long word in a sample licence.']
      }})
    })
  }
  await settings.press('Enter')
  return page.getByRole('link',{name:'Open source licences'})
}
const groups:Record<string,Group>={
  'words':async (p,check)=>{
    await clock(p,'2027-05-10','12:40')
    for(const [name,path,control] of [
      ['fixed-time',trip+'/today',p.locator('.today-row').filter({hasText:'Fixed'}).first()],
      ['backup-words','/settings',button(p,'Back up everything')]
    ] as const){
      await p.goto(path)
      await control.waitFor()
      await control.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
      await check(name,control)
    }
  },
  'folder':async(p,check)=>{
    await p.goto('/import')
    await button(p,'Choose a file').waitFor()
    await settle(p)
    const tab=p.getByRole('group',{name:'Where the trip comes from'}).getByRole('button',{name:'Folder',exact:true})
    await tab.press('Enter')
    await p.locator('.drop-tab').waitFor()
    await expect(tab).toHaveAttribute('aria-pressed','true')
    await check('folder',p.locator('.drop-tab'))
  },
  'offset':async(p,check)=>{
    await p.goto(trip+'?sheet=bookings')
    const rows=p.locator('.bookings-tab__row')
    await rows.last().evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await check('rows',rows.last())
    await p.goto(today)
    await choose(p,'Add a stop')
    const save=p.locator('[role=dialog] .paper-actions,dialog[open] .paper-actions').first()
    await save.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await check('add-actions',save)
  },
  'lost':async(p,check)=>{
    await p.addInitScript(()=>{
      Object.assign(window,{Capacitor:{isNativePlatform:()=>true,getPlatform:()=>'android'}})
      localStorage.setItem('tabiki:unsaved-words','1')
    })
    await p.goto('/')
    await check('lost',p.locator('.lost-words'))
  },
  'no-data':async(p,check)=>{
    await p.route('**/*.wasm',r=>r.abort())
    await p.goto('/')
    await check('no-data',button(p,'Reload'))
  },
  'install':async(p,check)=>{
    await p.goto('/settings')
    await button(p,'Restore').waitFor()
    await p.evaluate(()=>window.dispatchEvent(new Event('beforeinstallprompt',{cancelable:true})))
    await check('install',button(p,'Not now'))
    await p.evaluate(()=>window.dispatchEvent(new Event('offline')))
    await check('both-notices',p.locator('.offline-banner'))
  },
  'update':async(p,check)=>{
    // Only the worker belongs to this test. The notice belongs to the built app.
    await p.addInitScript(()=>{
      const registration=Object.assign(new EventTarget(),{active:new EventTarget(),waiting:null as EventTarget|null,update:()=>Promise.resolve()})
      const service=Object.assign(new EventTarget(),{
        controller:{postMessage(){}},
        getRegistration:()=>Promise.resolve(registration),
        ready:new Promise(()=>{}),
      })
      Object.defineProperty(navigator,'serviceWorker',{value:service,configurable:true})
      window.addEventListener('update-ready',()=>{
        registration.waiting=new EventTarget()
        registration.dispatchEvent(new Event('updatefound'))
      })
    })
    await p.goto('/settings')
    await button(p,'Restore').waitFor()
    const log=await observe(p)
    await p.evaluate(()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'VERSION_DOES_NOT_FIT'}})))
    await check('no-room',p.getByText(/A new version of Tabiki does not fit/))
    for(let i=0;i<2;i++){
      await p.evaluate(()=>window.dispatchEvent(new Event('update-ready')))
      await settle(p)
    }
    await check('update',button(p,'Update'))
    keep('update-events',await log.jsonValue())
  },
  'route':mapWindow('route'),
  'point':mapWindow('point'),
  'filters':async(p,check)=>{
    await p.goto('/')
    await choose(p,/Filters and years/)
    await check('filters',button(p,/Filters and years/))
  },
  'layers':async (p,check)=>{
    await p.goto(trip)
    await choose(p,'Find a place')
    const tools=p.getByRole('region',{name:'Find a place'})
    const busy=tools.getByRole('button',{name:'Busy areas',exact:true})
    await expect(busy).toBeEnabled()
    await busy.click()
    await check('busy',tools.getByRole('button',{name:'Places to find'}))
    await busy.press('Enter')
    await tools.getByRole('button',{name:'Street photos',exact:true}).click()
    await check('photos',p.getByText('Street photos are not available yet.',{exact:false}).first())
  },
  'ways':async (p,check)=>{
    await clock(p,'2027-05-01','09:00')
    await p.goto(trip)
    await choose(p,'Find a place')
    const tools=p.getByRole('region',{name:'Find a place'})
    const show=tools.getByText('Stops and ways',{exact:true})
    if(await show.count())await show.press('Enter');else return check('ways',tools)
    await check('ways',tools.getByRole('list',{name:'Stops and ways'}))
  },
  'views':async (p,check)=>{
    await p.goto(trip)
    await mapReady(p)
    await choose(p,'By hour')
    await check('hours',p.locator('.plan-hour-column').first())
    await choose(p,'Whole trip')
    await check('whole',p.locator('.plan-trip-overview'))
    await choose(p,'By day')
    await mapReady(p)
    await button(p,'Open all days').focus()
    await settle(p)
    await choose(p,'Open all days')
    // The first two days can be visible while the map still follows one stop.
    await button(p,'Close all days').waitFor()
    await mapReady(p)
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
    await button(p,'Choose stops').focus()
    await settle(p)
    await choose(p,'Choose stops')
    await check('choose-stops',p.getByRole('checkbox',{name:/^Add/}).first())
    await p.getByLabel('Name',{exact:true}).first().fill('Flight to Portugal')
    await choose(p,'Cancel')
    await check('leave-booking',p.getByRole('group',{name:'Leave without saving?'}))
  },
  'no-save':async(p,check)=>{
    await p.goto(trip)
    await use(p.locator('.open-day__stops button').first())
    await choose(p,'Edit')
    await p.locator('#stop-name').fill('Portugal')
    await p.evaluate(async()=>{
      const app=document.querySelector('#app') as HTMLElement & {__vue_app__:{_context:{provides: Record<symbol,ISqliteAdapter>}}}
      const services=app.__vue_app__._context.provides
      const db=Object.getOwnPropertySymbols(services).find(s=>s.description==='db')!
      await services[db].execute("CREATE TEMP TRIGGER failed BEFORE UPDATE ON items BEGIN SELECT RAISE(ABORT, 'Test'); END")
    })
    const log=await observe(p)
    await choose(p,'Save')
    await check('failed-save',p.getByRole('alert').first())
    keep('failed-save-events',await log.jsonValue())
  },
  'signal':async(p,check)=>{
    await p.goto('/settings')
    await button(p,'Restore').waitFor()
    const log=await observe(p)
    let first=true
    for(const event of ['offline','offline','online','online']){
      await p.evaluate(e=>window.dispatchEvent(new Event(e)),event)
      await settle(p)
      if(first)await check('no-signal',p.locator('.offline-banner'))
      first=false
    }
    keep('signal-events',await log.jsonValue())
  },
  'slow':async(p,check)=>{
    let unblock=()=>{}
    const blocked=new Promise<void>(resolve=>{unblock=resolve})
    await p.route(/\/assets\/ImportView.*\.js/,async r=>{await blocked; await r.abort()})
    await p.goto('/')
    await choose(p,/New trip or import/)
    const log=await observe(p)
    await choose(p,'Import a trip')
    try{await check('loading',p.getByText('Loading…',{exact:true}))}finally{unblock()}
    await check('missing-page',button(p,'Try again'))
    keep('loading-events',await log.jsonValue().catch(()=>['The app loaded the page again.']))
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
    await check('bad-date',p.locator('#trip-end'))
  },
  'plan':async(p,check)=>{
    await clock(p,'2027-05-01','09:00')
    await p.goto(trip)
    await mapReady(p)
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
    await mapReady(p)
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
    await use(p.locator('.today-current,.today-next button[aria-haspopup=dialog],.today-row').first())
    await check('today-stop',p.getByRole('dialog'))
  },
  'ticket':async(p,check)=>{
    await clock(p,'2027-05-10','08:30')
    await p.goto(today)
    await readyToday(p)
    await check('flight',p.locator('.today-next'))
    await choose(p,'Open the ticket')
    await check('ticket',p.getByRole('dialog'))
  },
  'test':async(p,check)=>{
    await clock(p,'2027-12-01','09:00')
    await p.goto(trip)
    await choose(p,/^Try the Today screen/)
    await p.locator('.test-band').first().waitFor()
    await p.waitForURL(/\/today/)
    await readyToday(p)
    await check('test-day',p.locator('.test-band').first())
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
    await check('next-time',p.locator('.stop[data-mark="next"]'))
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
    // The first visit adds Today only after it reads the database.
    await p.getByRole('link',{name:'Today'}).waitFor()
    await choose(p,/not on the map/)
    await check('off-map',button(p,/Arrive in Lisbon/))
    await choose(p,/Arrive in Lisbon/)
    await check('locate',button(p,'Take the middle of the map'))
  },
}
for(const name of ['ticket-wait','ticket-choose','ticket-problem','ticket-none','ticket-missing','ticket-lost']){
 groups['new-proof-'+name]=async(page,check)=>{
   if(name==='ticket-none')await stubNetwork(page)
   else if(name==='ticket-lost'){
     await page.route(/^https:/,r=>r.abort())
     await page.addInitScript(()=>{
       Object.assign(window,{Capacitor:{isNativePlatform:()=>true}})
       const list=Array.from({length:8},(_,n)=>({id:'attachment-'+n,name:'The train from Lisbon to Porto on Friday '+n+'.pdf'}))
       localStorage.setItem('tabiki:waiting-files',JSON.stringify(list))
     })
     await installSeededDb(page,seedOf(sampleTrip()))
   }else await fillPhone(page)
   await clock(page,'2027-05-13','13:30')
   await page.goto(name==='ticket-none'||name==='ticket-lost'?'/':'/settings')
   await page.getByRole('heading',{level:1}).first().waitFor()
   if (name==='ticket-missing') {
     await arrive(page,'failed')
     await page.getByText(/A file did not arrive/).first().waitFor()
   } else if(name==='ticket-lost') {
     await page.locator('.waiting-file__words').waitFor()
   } else {
     await arrive(page)
     await button(page,'Choose the booking').waitFor()
     if(name!=='ticket-wait'){
       await choose(page,'Choose the booking')
       await page.getByRole('heading',{name:'Which booking gets this file?'}).waitFor()
       if(name==='ticket-none')await page.getByText(/You have no booking yet/).waitFor()
       else await button(page,/Flight to Lisbon/).waitFor()
       if (name==='ticket-problem'){
         await arrive(page,'unsaved')
         await page.getByRole('alert').filter({hasText:'Tabiki could not save the file.'}).waitFor()
       }
     }
   }

   await check(name,page.locator('body'))
 }
}

async function readColour(page:Page, issues:Array<{id:string,nodes:Array<{target:unknown[],failureSummary?:string}>}>){
  const choices=issues.filter(f=>f.id==='color-contrast'||f.id==='label-content-name-mismatch').flatMap(f=>f.nodes.map(n=>[f.id,n.target.join(' '),n.failureSummary?.trim().slice(0,165)]))
  return page.evaluate(rows=>rows.map(([rule,where,why])=>{
    let element
    try{element=document.querySelector(where!)}catch{}
    if(!element)return {rule,where,why}
    const tag=(e:Element)=>[e.tagName,e.classList[0]].filter(Boolean).join('.')
    const ink=getComputedStyle(element)
    const box=element.getBoundingClientRect()
    const layers=[]
    const flags=new Set<string>()
    for(let e:Element|null=element;e;e=e.parentElement){
      const style=getComputedStyle(e)
      if(style.opacity!=='1')flags.add('opacity '+style.opacity)
      if(style.backgroundImage!=='none')flags.add('picture '+tag(e))
      if(style.mixBlendMode!=='normal')flags.add('mixed '+tag(e))
      if(style.backgroundColor!=='rgba(0, 0, 0, 0)')layers.push([tag(e),style.backgroundColor])
      if(style.visibility!=='visible')flags.add('hidden')
      if(style.filter!=='none')flags.add('filter')
    }
    const seen=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)
    const covered=seen?(element.contains(seen)?null:tag(seen)):'outside'
    return {rule,where,why,part:tag(element),ink:ink.color,fill:ink.getPropertyValue('-webkit-text-fill-color'),size:ink.fontSize,weight:ink.fontWeight,layers,flags:Array.from(flags),covered}
  }),choices)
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
    const letters:string[]=[],cut:string[]=[],stuck:string[]=[]
    const overflow=[document.documentElement.scrollWidth-innerWidth,document.body.scrollWidth-innerWidth]
    if(innerWidth===320){
      const range=document.createRange()
      const words=document.createTreeWalker(base,NodeFilter.SHOW_TEXT)
      const groups=new Set<HTMLElement>()
      while(words.nextNode()){
        const term=words.currentNode
        const owner=term.parentElement
        if(!owner||!term.textContent?.trim()||owner.closest('script,style,svg,[hidden],[inert],[aria-hidden=true],.sr-only,.maplibregl-canvas-container,option,select,textarea'))continue
        if(getComputedStyle(owner).visibility!=='visible')continue
        range.selectNodeContents(term)
        const boxes=[...range.getClientRects()].filter(b=>b.width>0&&b.height>0)
        if(!boxes.length)continue
        const label=name(owner)
        if(boxes.some(b=>b.left < -2||b.right > innerWidth+2))letters.push(label)
        let at:HTMLElement|null=owner
        while(at&&at!==document.body){
          if(at.clientWidth&&at.clientHeight){
            const style=getComputedStyle(at)
            if(style.overflowX==='hidden'||style.overflowX==='clip'||style.overflowY==='hidden'||style.overflowY==='clip'){
              const frame=at.getBoundingClientRect()
              const clipped=boxes.some(b=>(
                (style.overflowX!=='visible'&&style.overflowX!=='auto'&&style.overflowX!=='scroll'&&(b.left<frame.left-3||b.right>frame.right+3))||
                (style.overflowY!=='visible'&&style.overflowY!=='auto'&&style.overflowY!=='scroll'&&(b.top>frame.bottom-4||b.bottom<frame.top+4))
              ))
              if(clipped&&!groups.has(owner)){groups.add(owner);cut.push([label,at.classList[0]||at.tagName].join(' in '))}
            }
          }
          at=at.parentElement
        }
      }
      for(const e of base.querySelectorAll<HTMLElement>('.paper-window,.paper-body,.today-sheet__body,.trip-detail__body,.map-leaf,.paper-results,.paper-viewer,main,.trip-detail__stage')){
        if(e.getClientRects().length&&e.clientHeight<24&&e.scrollHeight>48)stuck.push(name(e)+' at '+e.clientHeight+' px')
      }
    }
    return {letters:letters.slice(0,30),cut:cut.slice(0,30),stuck,overflow,size:[innerWidth,innerHeight,getComputedStyle(document.documentElement).fontSize],wide:wide.slice(0,20),covered,bar:bar.map(name),body:body?.clientHeight, running:document.getAnimations().filter(a=> a.playState==='running').map(a=>[a.constructor.name,a.effect?.getTiming().duration]), contrast:matchMedia('(prefers-contrast: more)').matches,forced:matchMedia('(forced-colors: active)').matches}
  })
}
const tree = (page:Page) => page.locator('body').ariaSnapshot()
async function pageOrder(page:Page,name:string) {
  const saved=await page.evaluateHandle(()=>({
    seen:new Set<Element>(),
    first:document.activeElement,
    scroll:[document.documentElement,...document.querySelectorAll<HTMLElement>('*')].filter(e=>e.scrollHeight>e.clientHeight||e.scrollWidth>e.clientWidth)
      .map(e=>({e,top:e.scrollTop,left:e.scrollLeft})),
  }))
  const log:unknown[]=[]
  let pictures=0
  try {
    for(let index=0;index<80;index++) {
      await page.keyboard.press('Tab')
      await settle(page)
      const step=await saved.evaluate(({seen})=>{
        const e=document.activeElement
        if(!e||e===document.body)return 'browser'
        if(seen.has(e))return 'again'
        seen.add(e)
        const box=e.getBoundingClientRect()
        const x=Math.max(0,box.left),y=Math.max(0,box.top)
        const width=Math.min(innerWidth,box.right)-x,height=Math.min(innerHeight,box.bottom)-y
        const hit=width>0&&height>0&&[.5,.15,.85].some(i=>[.5,.15,.85].some(j=>e.contains(document.elementFromPoint(x+width*i,y+height*j))))
        const style=getComputedStyle(e)
        const line=style.outlineStyle!=='none'&&parseFloat(style.outlineWidth)>=1
        const label=e.getAttribute('aria-label')||e.id||e.textContent?.trim().slice(0,55)
        return {label,node:e.tagName,part:e.classList[0],hit,line,outline:style.outline,shadow:style.boxShadow,
          rect:[box.x,box.y,box.width,box.height].map(Math.round)}
      })
      if(typeof step==='string'){
        if(step==='again'||log.at(-1)==='browser')break
      } else if(!step.hit&&pictures<3&&test.info().project.name==='chromium'){
        await page.screenshot({path:out+'/'+name+'-tab-'+index+'.png'})
        pictures++
      }
      log.push(step)
    }
  } finally {
    await saved.evaluate(({first,scroll})=>{
      if(first instanceof HTMLElement&&first.isConnected&&first!==document.body)first.focus({preventScroll:true})
      else if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
      for(const {e,top,left} of scroll)if(e.isConnected)e.scrollTo({top,left,behavior:'instant'})
    })
    await saved.dispose()
  }
  return log
}
async function measure(page:Page,name:string) {
  await settle(page)
  keep(name+'-tree',await tree(page))
  const report: Record<string,unknown>={}
  report.initial=await page.evaluate(()=>[document.activeElement?.tagName,document.activeElement?.className,document.activeElement?.closest('dialog,[role=dialog]')!==null])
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
    await settle(page)
    const palette=()=>page.evaluate(()=>{
      const base=document.querySelector('dialog[open], [role=dialog]')??document.body
      const describe=(e:Element)=>{
        const st=getComputedStyle(e)
        return [e.tagName,e.classList[0],st.color,st.backgroundColor,st.getPropertyValue('-webkit-text-fill-color'),st.getPropertyValue('--paper-ink'),st.getPropertyValue('--paper-bg')]
      }
      return [document.documentElement, document.body,...base.querySelectorAll('.paper-page, .paper-window, h1, h2, label, button, a, p, small, .date-field__words')].slice(0,42).map(describe)
    })
    const before=await palette()
    if(test.info().project.name==='webkit') await page.screenshot()
    const {violations,incomplete} = await new AxeBuilder({ page }).analyze()
    report[colorScheme] = {
      before,after:await palette(),
      violations:violations.map(v=>({id:v.id,impact:v.impact,tags:v.tags,places:v.nodes.slice(0,10).map(n=>[n.target,n.failureSummary])})),
      colours:await readColour(page,incomplete),
      incomplete:incomplete.map(v=>[v.id,v.nodes.length]),
      shape:await shape(page)
    }
    if(violations.some(v=>v.id==='color-contrast')){
      await page.screenshot({path:out+'/'+name+'-'+colorScheme+'-contrast.png'})
      const find=violations.find(v=>v.id==='color-contrast')!.nodes[0].target.join(' ')
      const offending=page.locator(find).first()
      if(await offending.count()) {
        report[colorScheme+'-contrast']=await offending.evaluate(e=>{
          const st=getComputedStyle(e)
          return [e.tagName,st.color,st.backgroundColor,st.getPropertyValue('-webkit-text-fill-color'),st.getPropertyValue('--paper-ink'),st.getPropertyValue('--paper-bg')]
        })
      }
      await settle(page)
      const again=await new AxeBuilder({page}).withRules('color-contrast').analyze()
      report[colorScheme+'-again']=again.violations.map(v=>v.nodes.slice(0,4).map(n=>[n.target,n.failureSummary]))
    }
    keep(name,report)
    console.log(name,colorScheme,violations.map(v=>v.id).join(','))
  }
  for (const [width,height,scale] of [[320,568,100],[320,568,200],[320,568,312],[664,320,100],[717,800,100],[1024,768,100]]) {
    await page.setViewportSize({width,height})
    await page.evaluate(size=>document.documentElement.style.fontSize=size+'%',scale)
    report[width+'-'+scale]=await shape(page)
    if(width===320 && scale===312 && ['next-time','all','search','busy','photos','whole','hours'].includes(name)){
      const start=page.locator('.stop[data-mark="next"] .stop__start')
      if(await start.count()){
        const data:unknown[]=[]
        const size=async(phase:string)=>{
          const m=await start.first().evaluate(e=>{
            const par=e.closest('.stop')!, words=e.closest('.stop__words')!
            const r=e.getBoundingClientRect()
            const s=getComputedStyle(e)
            return {text:e.textContent,room:words.getBoundingClientRect().width,over:par.scrollWidth-par.clientWidth,
            font:s.fontSize,box:[r.left,r.top,r.width,r.right].map(x=>Math.round(x*10)/10),view:[innerWidth,innerHeight]}
          })
          data.push({phase,...m})
        }
        await size('initial')
        await page.waitForTimeout(300)
        await size('after 300')
        await page.waitForTimeout(1000)
        await size('after 1300')
        const saved=await page.evaluateHandle(()=>[document.documentElement,...document.querySelectorAll<HTMLElement>('body *')].filter(e=>e.scrollHeight>e.clientHeight||e.scrollWidth>e.clientWidth).map(e=>({e,top:e.scrollTop,left:e.scrollLeft})))
        await start.first().evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}))
        await settle(page)
        await size('in the list')
        if(!name.startsWith('friend-'))await page.screenshot({path:out+'/'+name+'-read.png'})
        await size('painted')
        const reading=await shape(page)
        report['at-312']=reading
        await saved.evaluate(items=>{for (const v of items)v.e.scrollTo({top:v.top,left:v.left,behavior:'instant'})})
        await saved.dispose()
        await settle(page)
        await size('back')
        await page.evaluate(()=>document.documentElement.style.fontSize='200%')
        await settle(page)
        const basis=await shape(page)
        await size('again at 200')
        await page.evaluate(()=>document.documentElement.style.fontSize='312%')
        await settle(page)
        await size('again at 312')
        await page.waitForTimeout(900)
        await size('900 later')
        report['again-312']=await shape(page)
        report['again-200']=basis
        keep(name+'-events',data)
      }
    }
    if(width===320 && scale===312)report.widths=await page.evaluate(()=>[...document.querySelectorAll('.paper-window,.paper-window h2,.paper-window .paper-body,.map-days button,.map-tools-panel__search,.stop[data-mark="next"],.stop[data-mark="next"] .stop__words,.stop[data-mark="next"] .stop__start')].map(e=>{
      const style=getComputedStyle(e)
      const r=e.getBoundingClientRect()
      return [e.className,style.fontSize,style.fontFamily,r.width,r.height,e.clientWidth,e.scrollWidth,style.lineHeight,style.overflowY]
    }))
    if(width===320 && scale===312)await page.screenshot({path:out+'/'+name+'-phone.png'})
    if(width===320 && scale===200)await page.screenshot({path:out+'/'+name+'-large.png'})
  }
  await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
  await page.setViewportSize(phone.viewport)
  await page.emulateMedia({contrast:'more',colorScheme:'light',reducedMotion:'reduce'})
  report.more = await shape(page)
  for (const colorScheme of ['light','dark'] as const) {
    await page.emulateMedia({colorScheme,contrast:'more',forcedColors:'none',reducedMotion:'reduce'})
    if(name!=='privacy')await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
    await settle(page)
    await settle(page)
    if(test.info().project.name==='webkit') await page.screenshot()
    const scan=await new AxeBuilder({page}).withRules('color-contrast').analyze()
    if(scan.violations.length){
      report[colorScheme+'-more-early']=scan.violations.map(v=>v.nodes.slice(0,5).map(n=>[n.target,n.failureSummary]))
      await settle(page)
      await page.screenshot()
      const again=await new AxeBuilder({page}).withRules('color-contrast').analyze()
      report[colorScheme+'-more']=again.violations.map(v=>v.nodes.slice(0,5).map(n=>[n.target,n.failureSummary]))
      continue
    }
    report[colorScheme+'-more']=scan.violations.map(v=>v.nodes.slice(0,5).map(n=>[n.target,n.failureSummary]))
  }
  if(test.info().project.name==='chromium'){
    await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'})
    report.forced = await shape(page)
    await page.screenshot({path:out+'/'+name+'-forced.png'})
  }
  await page.emulateMedia({colorScheme:'light',contrast:'no-preference',forcedColors:'none',reducedMotion:'reduce'})
  report.focus=await page.evaluate(()=>[document.activeElement?.tagName,document.activeElement?.className,document.activeElement?.closest('dialog,[role=dialog]')!==null])
  const top=name==='full'?page.getByRole('dialog',{name:'This phone is full'}):page.getByRole('dialog').last()
  if(await top.count() && name!=='calendar'){
    const log=[]
    const original=await page.evaluateHandle(()=>document.activeElement as HTMLElement)
    const count=await top.locator('button:enabled:visible, a[href]:visible, input:enabled:visible, textarea:enabled:visible, select:enabled:visible, summary:visible').count()
    for(const key of ['','Shift+Tab',...Array(Math.min(25,count+2)).fill('Tab')]){
      if(key)await page.keyboard.press(key)
      await settle(page)
      if(!await top.count()){log.push([key,'closed']);break}
      log.push(await top.evaluate((el,key)=>{
        const e=document.activeElement as HTMLElement
        if(!e||e===document.body)return [key,'browser']
        const b=e.getBoundingClientRect()
        const x=Math.max(0,b.left)+Math.max(0,Math.min(innerWidth,b.right)-Math.max(0,b.left))/2
        const y=Math.max(0,b.top)+Math.max(0,Math.min(innerHeight,b.bottom)-Math.max(0,b.top))/2
        const style=getComputedStyle(e)
        return [key,el.contains(e)?'in':'outside',e.getAttribute('aria-label')||e.id||e.textContent?.trim().slice(0,40),e.contains(document.elementFromPoint(x,y)),style.outlineStyle,style.outlineWidth,style.boxShadow]
      },key))
      const last=log.at(-1)
      if(last?.[1]==='in'&&!last[3]){
        const details=()=>page.evaluate(()=>{
          const e=document.activeElement
          if (!e)return null
          const r=e.getBoundingClientRect()
          const point=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
          return [e.contains(point),e.tagName,e.id,point?.tagName,point?.classList[0],r.x,r.y,r.width,r.height]
        })
        const start=await details()
        await page.waitForTimeout(420)
        const end=await details()
        if(end?.[0])last[3]=true
        else await page.screenshot({path:out+'/'+name+'-'+log.length+'-focus.png'})
        last.push(start,end)
      }
    }
    await original.evaluate(e=>e?.isConnected&&e.focus())
    report.tab=log
  } else if(name!=='calendar') {
    report.pageTabs=await pageOrder(page,name)
  }
  keep(name,report)
}

for(const [name,visit] of Object.entries(groups)){
  if(!['layers','views','search'].includes(name))continue
  test.describe('last check of '+name,()=>{
    test.use({hasTouch:name!=='folder'})
    test('read each screen',async({page})=>{
      page.setDefaultTimeout(15_000)
          if(name.startsWith('new-proof-')){}
    else if(['off-map','public','slow','no-data','folder'].includes(name))await stubNetwork(page)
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
    if(!['folder','import'].includes(name)&&!name.startsWith('new-proof-'))await clock(page,'2027-05-13','13:30')
      await visit(page,async(label,target)=>{
        await target.waitFor()
        // The other file follows these buttons through the next action.
        if(['delete-all','add-actions'].includes(label))return
        await measure(page,label)
      })
    })
  })
}
