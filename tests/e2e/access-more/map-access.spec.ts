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
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

test.use({ ...phone, hasTouch: false, reducedMotion: 'reduce' })
test.describe.configure({ timeout: 540_000, retries: 0 })
test.skip(({browserName})=>browserName!=='chromium','Only one set of pictures.')
const out = 'pictures/extra'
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
    for(let i=0;i<5;i++){
      await settle(page)
      if(!await page.evaluate(()=>document.getAnimations().some(a=>a.playState==='running')))break
    }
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

async function take(p:Page,name:string,loc?:Locator){
  for (const colorScheme of ['light','dark'] as const){
    await p.emulateMedia({colorScheme,reducedMotion:'reduce'})
    for(const width of [320,390,565]){
      await p.setViewportSize({width,height:width===320?568:width===390?844:800})
      for(const scale of [100,200]){
        await p.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale)
        if(loc)await loc.evaluate(e=>e.scrollIntoView({block:'center'}))
        await settle(p)
        await settle(p)
        await p.screenshot({path:out+'/'+[name,scale,width,colorScheme].join('-')+'.png'})
      }
    }
  }
  await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
  await p.setViewportSize(phone.viewport)
  await p.emulateMedia({colorScheme:'light',reducedMotion:'reduce'})
}
test.skip('the file',async({page:p})=>{
  await stubNetwork(p)
  await p.goto('/import')
  await button(p,'Folder').click()
  await p.getByText('Drop a folder here').waitFor()
  await take(p,'folder')
  await measure(p,'folder')
  const choose=button(p,'Choose a folder')
  await expect(choose).toBeVisible()
})
test.skip('the text',async({page:p})=>{
  const log:string[]=[]
  p.on('pageerror', e=>log.push(e.message.slice(0,250)))
  await stubNetwork(p)
  await p.goto('/import')
  await button(p,'Text').click()
  await settle(p)
  keep('text-immediate',await tree(p))
  keep('text-log',log)
  await p.getByRole('textbox').first().waitFor({timeout:5000})
  await take(p,'text')
  await measure(p,'text')
})
test.skip('the comparison',async({page:p})=>{
  await stubNetwork(p)
  await importSample(p)
  await previewSample(p,(_n,t)=>t.replaceAll('Arrive in Lisbon','Land in Lisbon'))
  await button(p,'Import').waitFor()
  await measure(p,'preview')
  await button(p,'Import').click()
  await button(p,'Save this trip').waitFor({timeout:7500})
  await take(p,'compare')
  await measure(p,'compare')
})
test('names in Settings and a booking',async({page:p})=>{
  await fillPhone(p)
  await p.goto('/settings')
  await take(p,'letters',p.getByRole('group',{name:'Colours'}))
  const pick=p.getByRole('switch',{name:'Plain letters for names'})
  await pick.press('Space')
  await expect(pick).toBeChecked()
  await clock(p,'2027-05-13','13:30')
  await p.goto(trip)
  await button(p,'Find a place').waitFor()
  await take(p,'letters-plan')
  await p.goto(trip+'/today')
  await button(p,'Later').waitFor()
  await take(p,'letters-today')
  await p.goto(booking(flight))
  await button(p,'Edit').waitFor()
  await take(p,'letters-booking')
  for(const font of ['plain','hand']){
    if(font==='hand'){
      await p.goto('/settings')
      await pick.press('Space')
      await expect(pick).not.toBeChecked()
      await p.goto(booking(flight))
    }
    await p.getByText('Other stops',{exact:true}).press('Enter')
    const day=p.locator('.booking-stops .tabiki-hand').first()
    await expect(day).toBeVisible()
    await take(p,'letters-stop-'+font,day)
    await button(p,'Edit').press('Enter')
    const notes=p.locator('#booking-notes')
    await p.getByText('More',{exact:true}).waitFor()
    if(!await notes.isVisible())await p.getByText('More',{exact:true}).press('Enter')
    await notes.fill('Leave bags at Sample House Lisbon')
    await take(p,'letters-notes-'+font,notes)
    await button(p,'Cancel').press('Enter')
    await button(p,'Leave').press('Enter')
  }
})
test.skip('the largest phone text',async({page:p})=>{
  await fillPhone(p)
  for(const [name,url] of [['trips','/'],['plan',trip],['today',trip+'/today'],['booking',booking(flight)],['settings','/settings']]){
    await p.goto(url)
    await p.getByRole('heading',{level:1}).first().waitFor()
    await p.setViewportSize({width:414,height:896})
    await p.evaluate(()=>document.documentElement.style.fontSize='312%')
    await settle(p)
    await settle(p)
    await p.screenshot({path:out+'/'+name+'-max.png'})
    keep(name+'-max',await shape(p))
  }
})
test.skip('the date field',async({page:p})=>{
  await fillPhone(p)
  await p.goto(trip)
  await choose(p,/^Edit Portugal/)
  await choose(p,'Open the calendar for End')
  await p.getByTestId('date-field-panel').waitFor()
  await take(p,'calendar')
})
test.skip('the signal',async({page:p})=>{
  await fillPhone(p)
  await p.goto('/settings')
  await button(p,'Restore').waitFor()
  await p.context().setOffline(true)
  await p.getByText(/No signal. Tabiki saves/).waitFor({timeout:5000})
  await take(p,'offline')
})
test('the name beside a fixed time and the backup buttons',async({page:p})=>{
  await fillPhone(p)
  for(const [name,path,control] of [
    ['fixed-time',trip+'/today',p.locator('.today-row').filter({hasText:'Fixed'}).first()],
    ['backup-words','/settings',button(p,'Back up everything')]
  ] as const){
    await p.goto(path)
    await control.waitFor()
    await take(p,name,control)
    for(const colorScheme of ['light','dark'] as const){
      await p.emulateMedia({colorScheme,reducedMotion:'reduce'})
      for(const width of [320,390,565]){
        await p.setViewportSize({width,height:width===320?568:width===390?844:800})
        await p.evaluate(()=>document.documentElement.style.fontSize='312%')
        await settle(p)
        await control.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}))
        await settle(p)
        await p.screenshot({path:out+'/'+[name,312,width,colorScheme].join('-')+'.png'})
      }
    }
  }
})
test.skip('the selected tab and the quiet words',async({page:p})=>{
  await fillPhone(p)
  for (const [name,url] of [['plan',trip],['settings','/settings']]) {
    await p.goto(url)
    await p.keyboard.press('Tab')
    if(name==='plan')await p.getByRole('tab',{name:'Plan'}).focus()
    else await p.getByRole('group',{name:'Colours'}).getByRole('button').first().focus()
    for(const colorScheme of ['light','dark'] as const){
      for(const mode of ['forced','more']){
        await p.emulateMedia({colorScheme, contrast:'more', forcedColors:mode==='forced'?'active':'none',reducedMotion:'reduce'})
        await expect(p.locator('html')).toHaveAttribute('data-theme',colorScheme)
        for(const width of [320,390,565]){
          await p.setViewportSize({width,height:width===320?568:width===390?844:800})
          if(name==='settings')await p.getByRole('group',{name:'Colours'}).evaluate(e=>e.scrollIntoView({block:'center'}))
          await settle(p)
          await settle(p)
          await p.screenshot({path:out+'/'+[name,mode,width,colorScheme].join('-')+'.png'})
        }
      }
    }
    await p.emulateMedia({colorScheme:'light',contrast:'no-preference',forcedColors:'none',reducedMotion:'reduce'})
  }
})
test.skip('the largest text before the page opens',async({page:p})=>{
  await fillPhone(p)
  await p.addInitScript(()=>{
    const resize=()=>document.documentElement?.style.setProperty('font-size','312%')
    resize()
    new MutationObserver(resize).observe(document,{childList:true})
  })
  for(const width of [320,390,414,565]){
    await p.setViewportSize({width,height:width===320?568:width===390?844:width===414?896:800})
    for(const [name,url] of [['trips','/'],['plan',trip],['today',trip+'/today'],['booking',booking(flight)],['settings','/settings']]){
      await p.goto(url)
      await p.getByRole('heading',{level:1}).first().waitFor()
      if(name==='plan')await p.locator('.open-day__stops button').first().waitFor()
      if(name==='trips')await p.locator('.field-journal__row').first().waitFor()
      await settle(p)
      await settle(p)
      const extra=await p.evaluate(()=>['.trip-detail','.trip-detail__stage','.trip-detail__body','.trip-detail__banner','.open-day__when','.trips-view','.paper-bar','.paper-bar button','.paper-bar a'].map(q=>{
        const e=document.querySelector(q); if(!e)return [];const b=e.getBoundingClientRect();return[q,b.x,b.y,b.width,b.height,e.scrollHeight,e.scrollWidth]}))
      keep(name+'-312-'+width,{...await shape(p),extra})
      for(const colorScheme of ['light','dark'] as const){
        await p.emulateMedia({colorScheme,reducedMotion:'reduce'})
        await settle(p)
        await p.screenshot({path:out+'/'+[name,312,width,colorScheme].join('-')+'.png'})
      }
    }
  }
})
