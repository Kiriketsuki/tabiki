/** Check focus on a plan opened from the test backup, after Settings scrolled. */
import {mkdirSync,writeFileSync} from 'node:fs'
import {expect,test,type Page} from '@playwright/test'
import {stubNetwork} from '@test/helpers/real-database'
import { instantAt } from '@/shared/clock'
import {fillPhone,phone,trip} from '@test/helpers/filled-trip'
const dir='pictures/restore-day'
mkdirSync(dir,{recursive:true})
test.use({...phone,reducedMotion:'reduce'})
test.describe.configure({timeout:120_000,retries:0})
for (const [stage,port] of [['before',4174],['after',4173]] as const){
 test.describe('plan after a restore '+stage,()=>{
  test.use({baseURL:'http://127.0.0.1:'+port})
  for(const [width,height] of [[320,568],[390,844],[565,800],[664,320]]){
   for(const colorScheme of ['light','dark'] as const) test('from settings to the map at '+width+' in '+colorScheme,async({page})=>{
    if(!process.env.CHECK_USUAL)throw Error('Two builds required')
    await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
    await fillPhone(page)
    await page.setViewportSize({width,height})
    await page.clock.setFixedTime(new Date('2027-05-16T12:00:00Z'))
    for(const size of width===664?[100]:[100,200,312]){
      await page.addInitScript(n=>{document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.fontSize=n+'%'},{once:true})},size)
      await page.goto(trip)
      const day=page.locator('.open-day').first()
      const words=day.getByRole('button',{name:'Sample day'})
      await words.waitFor()
      await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
      const prefix=dir+'/'+[stage,width,size,colorScheme].join('-')
      const record=async(label:string)=>{
        await page.evaluate(()=>document.fonts.ready)
        await page.waitForTimeout(350)
        const result=await page.evaluate(()=>{
          const active=document.activeElement!
          const scope=document.querySelector<HTMLElement>('.trip-detail')!
          const pos=(e:Element|null)=>{
            if(!e)return null
            const b=e.getBoundingClientRect()
            const at=(y:number)=>e.contains(document.elementFromPoint(b.x+b.width/2,y))
            return {box:[b.y,b.height].map(Math.round),edge:[b.top,b.bottom],visible:[at(b.top+2),at(b.top+b.height/2),at(b.bottom-2)]}
          }
          const frame=document.querySelector('.trip-map-surface')
          return {w:innerWidth,h:innerHeight,size:getComputedStyle(document.documentElement).fontSize,outer:scope.scrollTop,
          focus:active.classList[0]??active.tagName,tab:pos(document.querySelector('[role=tabpanel]')),bar:pos(document.querySelector('.paper-bar')),
          heading:pos(document.querySelector('.trip-detail__banner')),map:pos(frame),time:pos(document.querySelector('.open-day__stops .stop__start'))}
        })
        await page.screenshot({path:prefix+'-'+label+'.png',animations:'disabled'})
        return result
      }
      const first=await record('open')
      await words.press('Tab')
      const map=await record('map')
      await page.keyboard.press('Tab')
      const time=await record('stop')
      writeFileSync(prefix+'.json',JSON.stringify({first,map,time}))
      if(stage==='after'){
        expect.soft(map.focus).toBe('maplibregl-canvas')
        expect.soft(map.map?.visible).toEqual([true,true,true])
        // The bar can own a fraction of the last pixel of the border.
        expect.soft(map.map!.edge[1]-map.bar!.edge[0]).toBeLessThanOrEqual(1)
        expect.soft(time.time?.visible[1]).toBe(true)
        if(size===100)expect.soft(map.outer).toBe(0)
      }
    }
   })
  }
 })
}
const clock = (page: Page, date: string, time: string) =>
  page.clock.setFixedTime(instantAt(date, time, 'Europe/Lisbon'))
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', {name, exact: typeof name === 'string'}).first()
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    for(const a of document.getAnimations()) if(a instanceof CSSTransition) a.finish()
    for(const n of document.querySelectorAll('body *'))if(n.firstChild)void getComputedStyle(n).color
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
            const frame=el.parentElement!.getBoundingClientRect()
            return {active:el===document.activeElement,top:shown(r.top+1),end:shown(r.bottom-1),outline:getComputedStyle(el).outlineStyle,start:el.hasAttribute('data-focus-start'),coords:[r.top,r.bottom,frame.top,frame.bottom]}
          })
          const first=await testFile()
          await page.screenshot({path:dir+'/read-'+size+'-'+width+'-'+colorScheme+'.png',caret:'hide',animations:'disabled'})
          await page.keyboard.press('End')
          await page.waitForTimeout(600)
          const end=await testFile()
          await page.screenshot({path:dir+'/end-'+size+'-'+width+'-'+colorScheme+'.png',caret:'hide',animations:'disabled'})
          facts.push({popup,size,width,colorScheme,first,end})
          if(stage==='after'){
            expect.soft(first.active).toBe(true)
            expect.soft(first.top,'first line at '+size+' '+width+' '+colorScheme).toBe(true)
            expect.soft(end.end,'last line at '+size+' '+width+' '+colorScheme).toBe(true)
            expect.soft(first.outline).toBe('solid')
          }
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
