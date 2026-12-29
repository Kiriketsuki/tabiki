/** Compare the branch with its parent at the usual size of text. */
import { mkdirSync, writeFileSync } from 'node:fs'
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
const out = 'pictures/usual'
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
async function photograph(page: Page, label: string, root:string, width:number) {
  // Hold the same time and scroll position in both builds. Do not hide any app controls.
  if(label==='test-day')await page.locator('.today-next').waitFor()
  if(label==='next-time')await page.waitForTimeout(1250)
  if(['delete-all','leave','leave-trip','delete-stop','leave-booking'].includes(label)){
    const lose=page.locator('.safe-question__lose')
    if(await lose.count())await expect(lose.first()).toBeEnabled()
  }
  if(label==='booking')await page.getByText(/PDF saved\. Open it while online/).waitFor()
  if(label==='file')await page.getByText(/Tabiki could not open this PDF/).waitFor()
  if(label==='ticket'){
    await page.locator('.paper-viewer canvas,.paper-viewer img').first().waitFor()
    await page.getByText(/Opening page/).waitFor({state:'hidden'})
  }
  if(label==='delete-trip')await expect(page.getByRole('dialog').getByRole('button',{name:'Delete trip',exact:true})).toBeEnabled()
  await settle(page)
  for (const colorScheme of ['light','dark'] as const) {
    await page.emulateMedia({colorScheme, reducedMotion:'reduce'})
    if(label!=='privacy'&&await page.locator('html[data-theme]').count())await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
    await settle(page)
    await settle(page)
    const name=root+'/'+[label,100,width,colorScheme].join('-')
    const take=()=>page.screenshot({animations:'disabled',caret:'hide'})
    let image=await take(), stable=false
    for(let n=0;n<10;n++){
      await settle(page)
      const next=await take()
      stable=next.equals(image)
      image=next
      if(stable)break
    }
    writeFileSync(name+'.png',image)
    const geometry=await page.evaluate(()=>{
      const reading=(el:Element)=>[el.tagName,el.classList[0]||'',(el.textContent??'').trim().replace(/\s+/g,' ').slice(0,34)]
      const box=(el:Element)=>{
        const {x,y,width,height}=el.getBoundingClientRect()
        return [x,y,width,height,el.scrollLeft,el.scrollTop].map(n=>Math.round(n*10)/10)
      }
      const order=[...document.querySelectorAll('header,footer,section,nav,button,input,textarea,dialog,a,p,ul,li,main,article,fieldset,form,label,h1,h2,h3,small,b,strong,summary,canvas,[role=dialog],.paper-body,.paper-window,.paper-bar,.paper-actions')]
      for(const el of document.querySelectorAll('div, [role=tabpanel], html, body')){
        if((el.scrollTop || el.scrollLeft) && !order.includes(el)) order.unshift(el)
      }
      const visible=order.filter(el=>{
        const b=el.getBoundingClientRect()
        return b.width>0&&b.height>0&&b.bottom>=0&&b.top<innerHeight&&getComputedStyle(el).visibility!=='hidden'
      })
      return {focus:document.activeElement&&reading(document.activeElement),width:innerWidth, height:innerHeight, font:getComputedStyle(document.documentElement).fontSize,parts:visible.map(el=>[...reading(el),...box(el)])}
    })
    writeFileSync(name+'.json',JSON.stringify({stable,...geometry}))
  }
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'})
  await settle(page)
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
for(const name of ['licences','licence','licence-none','licence-failed']){
 groups['new-proof-'+name]=async(page,check)=>{
    const open=await appSettings(page,name==='licence-failed')
    await open.press('Enter')
    const heading=page.getByRole('heading',{name:'Open source licences'})
    await expect(heading).toBeVisible()
    const back=button(page,'Back to Settings')

    if(name==='licence-failed'){
      await expect(page.getByRole('alert').filter({hasText:'Tabiki could not read the licences.'})).toBeVisible()
    }else{
      const field=page.getByRole('searchbox',{name:'Find a part or licence'})
      await expect(field).toBeVisible()
      await expect(page.locator('summary')).toHaveCount(2)
      if(name==='licence-none') {
        await field.fill('something else')
        await expect(page.getByRole('status').filter({hasText:'No part matches your search.'})).toBeVisible()
      }
      if(name==='licence') {
        await field.fill('versionedparcelable')
        await expect(page.locator('summary')).toHaveCount(1)
        await page.locator('summary').press('Enter')
        await expect(page.locator('.licences__terms')).toContainText('Full text for native')
      }
    }

   await check(name,heading)
 }
}
groups['report']=async(page,check)=>{
  await page.goto('/settings')
  const open=button(page,'Make a report')
  await expect(open).toBeEnabled()
  await open.press('Enter')
  await check('report',page.getByRole('region',{name:'Report file'}))
  await escape(page)
  await failFrame(page)
  await page.goto('/settings')
  await page.getByRole('heading',{name:'Tabiki could not open this page.'}).waitFor()
  await check('frame-failed',button(page,'Make a report'))
}
groups['new-proof-skipped-value']=async(page,check)=>{
  await stubNetwork(page)
  await previewSample(page,twoCodes)
  await expect(button(page,'Import')).toBeEnabled()
  await choose(page,/^1 thing to check/)
  await check('skipped-value',page.getByRole('listitem').filter({hasText:'line 28'}))
}
for(const [batch,port] of [['before',4174],['after',4173]] as const){
 for (const width of [390,565] as const) {
  const root=out+'/'+batch
  mkdirSync(root,{recursive:true})
  test.describe(batch+' at '+width,()=>{
   test.use({baseURL:'http://127.0.0.1:'+port,viewport:{width,height:width===390?844:800},colorScheme:'light'})
   for(const [name,visit] of Object.entries(groups)){
    test.describe(name,()=>{
     test.use({hasTouch:name!=='folder'})
     test('read each screen',async({page})=>{
       if(!process.env.CHECK_USUAL)throw Error('The second copy of Tabiki is missing.')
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
    try{
      await visit(page,async (label,target)=>{
        await target.waitFor()
        await photograph(page,label,root,width)
      })
    }catch(error){
      writeFileSync(root+'/'+name+'-'+width+'-error.txt',String(error).slice(0,600)+'\n'+await page.locator('body').ariaSnapshot())
      throw error
    }
     })
    })
   }
  })
 }
}

const notes = [
 'Your booking confirmation for the train from Lisbon to Porto on Friday.pdf',
 'ticket_without_a_space_'.repeat(6)+'.pdf',
 ...Array.from({length:6},(_,index)=>'A long name of a made-up ticket from an email '+index+'.pdf')
].map((name,index)=>({name,id:'attachment-'+index}))

for (const [stage,port] of [['before',4174],['after',4173]] as const) {
 test.describe('Ticket names '+stage,()=>{
  test.use({baseURL:'http://127.0.0.1:'+port, colorScheme:'light'})
  const dir='pictures/waiting/'+stage
  mkdirSync(dir,{recursive:true})
  for (const [width,height] of [[320,568],[390,844],[565,800],[568,320]] as const) {
   test('lost tickets at '+width,async({page})=>{
    await page.setViewportSize({width,height})
    await page.route(/^https:/, (route) => route.abort())
    await page.addInitScript((items) => {
     Object.assign(window, { Capacitor: { isNativePlatform: () => true } })
     localStorage.setItem('tabiki:waiting-files', JSON.stringify(items))
    }, notes)
    await installSeededDb(page, seedOf(sampleTrip()))
    await clock(page,'2027-05-13','13:30')
    const list=page.locator('.waiting-file__words')
    const ok=button(page,'OK')
    const facts:Record<string,unknown>={}
    for(const size of [100,200,312]){
     await page.goto('/')
     await ok.waitFor()
     await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',size)
     await settle(page)
     const shot=async (name:string)=>{
      const id=[name,size,width].join('-')
      const factsOf=async (target:Locator)=>target.evaluate(el=>{
       const b=el.getBoundingClientRect()
       const sees=(y:number)=>el.contains(document.elementFromPoint(b.left+b.width/2,y))
       return {y:b.y,height:b.height,head:sees(b.y+2),middle:sees(b.y+b.height/2),foot:sees(b.bottom-2),active:el===document.activeElement,scroll:el.scrollTop,overflow:el.scrollHeight-el.clientHeight}
      })
      facts[id]={ok:await factsOf(ok),words:await factsOf(list),room:await page.locator('main').evaluate(e=>e.clientHeight)}
      for (const colorScheme of ['light','dark'] as const) {
       await page.emulateMedia({colorScheme, reducedMotion:'reduce'})
       await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
       await settle(page)
       await page.screenshot({path:dir+'/'+id+'-'+colorScheme+'.png',animations:'disabled'})
      }
      writeFileSync(dir+'/'+width+'.json',JSON.stringify(facts,null,2))
     }
     await shot('tickets')
     await list.focus()
     await page.keyboard.press('End')
     await expect.poll(()=>list.evaluate(e=>e.scrollHeight-e.scrollTop-e.clientHeight)).toBeLessThan(2)
     await settle(page)
     await shot('end-tickets')
     await page.keyboard.press('Tab')
     await settle(page)
     await shot('ok')
    }
   })
  }
 })
}

for(const [stage,port] of [['before',4174],['after',4173]] as const){
 test.describe('Largest words '+stage,()=>{
  test.use({baseURL:'http://127.0.0.1:'+port})
  const dir='pictures/headings/'+stage
  mkdirSync(dir,{recursive:true})
  for(const name of ["settings","import","open-file","ticket-choose","licences","ticket-wait","ticket-missing","no-booking","missing"]){
   test('Words in '+name,async({page})=>{
    if(name==='no-booking'||name==='missing'){
      await fillPhone(page)
      await page.goto(name==='no-booking'?booking('missing'):'/trips/unknown')
      await expect(page.getByRole('heading',{level:1})).toHaveText(name==='no-booking'?'Booking not found':'This trip did not open')
    }else if(name==='settings'||name==='import'||name==='open-file'){
      await fillPhone(page)
      await page.goto('/'+name)
      await page.getByRole('heading',{level:1}).waitFor()
    }else{
      await groups['new-proof-'+name](page,async(label,target)=>{await target.waitFor()})
    }
    const facts: Record<string,unknown>={}
    for(const width of [320,390,565]){
      await page.setViewportSize({width,height:width===320?568:width===390?844:800})
      for(const size of [100,200,312]){
        await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',size)
        await settle(page)
        const slug=name+'-'+size+'-'+width
        const title=page.getByRole('heading',{level:1})
        const words=await title.evaluate(el=>{
          const range=document.createRange()
          const texts=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
          const split:string[]=[]
          for(let node=texts.nextNode();node;node=texts.nextNode()){
            for(const word of (node.textContent??'').matchAll(/\S+/g)){
              range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length)
              const rects=[...range.getClientRects()]
              if(new Set(rects.map(r=>r.top)).size!==1||rects.some(r=>r.right>innerWidth+1))split.push(word[0])
            }
          }
          return {split,letters:parseFloat(getComputedStyle(el).fontSize),rect:el.getBoundingClientRect().toJSON()}
        })
        facts[slug]=words
        for(const colorScheme of ['light','dark'] as const){
          await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
          await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
          await settle(page)
          await page.screenshot({path:dir+'/'+slug+'-'+colorScheme+'.png',animations:'disabled'})
        }
        writeFileSync(dir+'/'+name+'.json',JSON.stringify(facts))
        if(stage==='after'){
          expect.soft(words.split,slug).toEqual([])
          expect.soft(words.letters,slug).toBeGreaterThanOrEqual(size===100?32:64)
        }
      }
    }
   })
  }
 })
}

// The same keyboard path in both builds, including while the list fills in.
for(const [stage,port] of [['before',4174],['after',4173]] as const){
 test.describe('All days from the keys '+stage,()=>{
  test.use({baseURL:'http://127.0.0.1:'+port})
  const dir='pictures/headings/'+stage
  mkdirSync(dir,{recursive:true})
  for(const width of [320,390,565]){
   test('The end of the list at '+width,async({page})=>{
    await page.setViewportSize({width,height:width===320?568:width===390?844:800})
    await fillPhone(page)
    await clock(page,'2027-05-13','13:30')
    const facts:Record<string,unknown>={}
    for(const size of [100,200,312]){
      await page.goto(trip)
      await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',size)
      await button(page,'Open all days').waitFor()
      await settle(page)
      await page.waitForTimeout(500)
      const start=button(page,'Open all days')
      const end=button(page,'Close all days')
      const record=async(name:string,which:Locator)=>{
        const key=[name,size,width].join('-')
        await settle(page)
        for(const colorScheme of ['light','dark'] as const){
          await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
          await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
          await settle(page)
          const result=await which.evaluate(e=>{
            const box=e.getBoundingClientRect(),panel=e.closest('[role=tabpanel]')!
            const x=box.left+box.width/2
            const point=(y:number)=>e.contains(document.elementFromPoint(x,y))
            return {active:document.activeElement===e,line:e.matches(':focus-visible'),y:box.y,bottom:box.bottom,
              head:point(box.top+2),middle:point(box.top+box.height/2),foot:point(box.bottom-2),
              scroll:panel.scrollTop,height:panel.clientHeight,top:panel.getBoundingClientRect().top,
              box:box.toJSON(),outer:e.closest('.trip-detail')?.scrollTop,main:document.querySelector('main')?.scrollTop}
          })
          const id=key+'-'+colorScheme
          facts[id]=result
          writeFileSync(dir+'/keys-'+width+'.log',JSON.stringify(facts,null,2))
          await page.screenshot({path:dir+'/'+id+'.png',animations:'disabled'})
          if(stage==='after'){
            expect.soft(result.active,id+' focus').toBe(true)
            expect.soft(result.line,id+' line').toBe(true)
            expect.soft(result.middle,id+' reach').toBe(true)
          }
        }
      }
      await page.getByTestId('add-day').focus()
      await page.keyboard.press('Tab')
      await expect(start).toBeFocused()
      await settle(page)
      facts['start-'+size]=await start.evaluate(e=>{const p=e.closest('[role=tabpanel]')!;return {button:e.getBoundingClientRect().toJSON(),panel:p.getBoundingClientRect().toJSON(),scroll:p.scrollTop}})
      await page.keyboard.press('Enter')
      await expect(page.locator('.open-day')).toHaveCount(7)
      await settle(page)
      await page.waitForTimeout(500)
      await record('all-days-open',end)
      await page.keyboard.press('Space')
      await expect(page.locator('.open-day')).toHaveCount(0)
      await settle(page)
      await record('all-days-closed',start)
    }
   })
  }
 })
}

// The opening and both ways back use the same controls as the phone.
for(const [stage,port] of [['before',4174],['after',4173]] as const){
 test.describe('Licences from Settings '+stage,()=>{
  test.use({baseURL:'http://127.0.0.1:'+port})
  const dir='pictures/headings/'+stage
  mkdirSync(dir,{recursive:true})
  for(const width of [320,390,565]){
   test('Return to the link at '+width,async({page})=>{
    await page.setViewportSize({width,height:width===320?568:width===390?844:800})
    const start=await appSettings(page)
    const back=button(page,'Back to Settings')
    const facts:Record<string,unknown>={}
    for(const size of [100,200,312]){
      await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',size)
      await settle(page)
      await start.press('Enter')
      await back.waitFor()
      await page.getByRole('searchbox').waitFor()
      await settle(page)
      const describe=(action:Locator)=>action.evaluate(el=>{
        const box=el.getBoundingClientRect()
        const hit=[...el.getClientRects()].some(r=>el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
        return {name:el.textContent?.trim(),active:el===document.activeElement,focus:el.matches(':focus-visible'),hit,box:box.toJSON()}
      })
      const enter=await describe(back)
      if(size===200)await page.goBack()
      else await back.press('Enter')
      await start.waitFor()
      await settle(page)
      for(const colorScheme of ['light','dark'] as const){
        await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
        await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
        await settle(page)
        const key=['licences-back',size,width,colorScheme].join('-')
        const exit=await describe(start)
        facts[key]={enter,exit}
        writeFileSync(dir+'/licences-back-'+width+'.log',JSON.stringify(facts))
        await page.screenshot({path:dir+'/'+key+'.png',animations:'disabled'})
        if(stage==='after'){
          expect.soft(enter.active&&enter.hit,key+' enter').toBe(true)
          expect.soft(exit.active&&exit.hit,key+' return').toBe(true)
        }
      }
    }
   })
  }
 })
}

// Keep the focus in view when the text grows with the question or the licence already open.
for(const [stage,port] of [['before',4174],['after',4173]] as const){
 test.describe('Text grows on an open page '+stage,()=>{
  test.use({baseURL:'http://127.0.0.1:'+port})
  const dir='pictures/headings/'+stage
  mkdirSync(dir,{recursive:true})
  for(const width of [320,390,565]){
   for(const name of ['keep-trips','licence-name','check-price','preview-ok']){
    test(name+' at '+width,async({page})=>{
     page.setDefaultTimeout(15_000)
     await page.setViewportSize({width,height:width===320?568:width===390?844:800})
     const target=name==='check-price'?button(page,/^1 thing to check/):name==='preview-ok'?page.getByText('Everything is fine',{exact:true}):name==='keep-trips'?button(page,'Keep my trips'):page.locator('summary').filter({hasText:partName})
     if(name==='check-price'||name==='preview-ok'){
       await stubNetwork(page)
       if(name==='check-price')await previewSample(page,twoCodes)
       else await previewSample(page)
       await expect(button(page,'Import')).toBeEnabled()
       await expect(target).toBeVisible()
       if(name==='check-price')await target.press('Enter')
     }else if(name==='keep-trips'){
       await fillPhone(page)
       await choose(page,'Delete all trips')
       await expect(page.getByRole('group',{name:'Delete all trips?'}).getByRole('button',{name:'Delete all trips'})).toBeEnabled()
     }else{
       const open=await appSettings(page)
       await open.press('Enter')
       await target.press('Enter')
       await expect(page.locator('.licences__terms')).toHaveText(/Full text for native/)
     }
     const facts:Record<string,unknown>={}
     for(const size of [100,200,312]){
       await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',size)
       await settle(page)
       for(const colorScheme of ['light','dark'] as const){
         await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
         await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
         await settle(page)
         if(name==='preview-ok')await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
         const box=await target.evaluate(el=>{
           const b=el.getBoundingClientRect()
           const hit=(y:number)=>el.contains(document.elementFromPoint(b.left+b.width/2,y))
           return {active:el===document.activeElement,focus:el.matches(':focus-visible'),head:hit(b.top+2),middle:hit(b.top+b.height/2),foot:hit(b.bottom-2),y:b.top,bottom:b.bottom}
         })
         const key=[name,size,width,colorScheme].join('-')
         facts[key]=box
         writeFileSync(dir+'/'+name+'-'+width+'.log',JSON.stringify(facts))
         await page.screenshot({path:dir+'/'+key+'.png',animations:'disabled'})
         if(stage==='after')expect.soft((box.active||name==='preview-ok')&&box.middle,key+' focus').toBe(true)
         if(stage==='after'&&name==='check-price'&&size>=200)expect.soft(box.head&&box.foot,key+' both edges').toBe(true)
       }
     }
    })
   }
  }
 })
}

for (const [stage,port] of [['before',4174],['after',4173]] as const) {
  test.describe('preview a report '+stage,()=>{
    test.use({baseURL:'http://127.0.0.1:'+port,colorScheme:'light'})
    for(const width of [320,390,565])test('read before saving at '+width,async({page})=>{
      if(!process.env.CHECK_USUAL)throw Error('Missing the other build')
      await stubNetwork(page)
      await page.setViewportSize({width,height:width===320?568:width===390?844:800})
      await clock(page,'2027-05-13','13:30')
      await page.goto('/settings')
      const open=button(page,'Make a report')
      await expect(open).toBeEnabled()
      const popup=await open.getAttribute('aria-haspopup')
      await open.press('Enter')
      const dialog=page.getByRole('dialog',{name:'Make a report'})
      const file=dialog.getByRole('region',{name:'Report file'})
      await expect(file).toBeVisible()
      const dir='pictures/report/'+stage
      mkdirSync(dir,{recursive:true})
      const facts=[]
      for(const size of [100,200,312]){
        await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',size)
        for(const colorScheme of ['light','dark'] as const){
          await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
          await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
          await settle(page)
          await dialog.getByLabel('What happened?').press('Tab')
          await settle(page)
          const testFile=()=>file.evaluate(el=>{
            const r=el.getBoundingClientRect()
            const shown=(y:number)=>el.contains(document.elementFromPoint(r.x+r.width/2,y))
            return {active:el===document.activeElement,top:shown(r.top+1),end:shown(r.bottom-1),outline:getComputedStyle(el).outlineStyle}
          })
          const first=await testFile()
          await page.screenshot({path:dir+'/read-'+size+'-'+width+'-'+colorScheme+'.png',caret:'hide',animations:'disabled'})
          await page.keyboard.press('End')
          await page.waitForTimeout(600)
          const end=await testFile()
          await page.screenshot({path:dir+'/end-'+size+'-'+width+'-'+colorScheme+'.png',caret:'hide',animations:'disabled'})
          facts.push({popup,size,width,colorScheme,first,end})
          await page.keyboard.press('Home')
          await page.waitForTimeout(500)
        }
      }
      writeFileSync(dir+'/read-'+width+'.json',JSON.stringify(facts))
      await page.keyboard.press('Escape')
      await expect(open).toBeFocused()
    })
  })
}
