/** Watch the open search as text grows around the current button. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test, type Page, type Locator } from '@playwright/test'
import { fillPhone, phone, trip } from '@test/helpers/filled-trip'
import { instantAt } from '@/shared/clock'

test.use({ ...phone, reducedMotion:'reduce' })
test.describe.configure({ retries:0,timeout:180_000 })
async function settle(page:Page){
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
    for (const effect of document.getAnimations()) if(effect instanceof CSSTransition)effect.finish()
  })
}
async function visible(el:Locator){
  return el.evaluate(e=>{
    const rect=e.getBoundingClientRect()
    const frame=e.closest('.map-tools-panel')?.getBoundingClientRect()
    const within=(x:number,y:number)=>e.contains(document.elementFromPoint(x,y))
    const x=rect.left+rect.width/2
    return {active:document.activeElement===e,focus:e.matches(':focus-visible'),label:e.textContent?.trim().slice(0,26),head:within(x,rect.top+2),middle:within(x,rect.top+rect.height/2),tail:within(x,rect.bottom-2),y:rect.top,bottom:rect.bottom,frame:frame?[frame.top,frame.bottom]:null,css:getComputedStyle(e).fontSize}
  })
}

if(process.env.CHECK_USUAL){
  for(const [stage,port] of [['before',4174],['after',4173]] as const) {
    test.describe(stage,()=>{
      test.use({baseURL:'http://127.0.0.1:'+port})
      const dir='pictures/focus/'+stage
      mkdirSync(dir,{recursive:true})
      for(const width of [320,390,565,568])for(const size of [100,200,312]){
        test('Open search at '+width+' with '+size+'% text',async({page})=>{
          await fillPhone(page)
          await page.clock.setFixedTime(instantAt('2027-05-13','13:30','Europe/Lisbon'))
          const tools=page.getByRole('region',{name:'Find a place'})
          const open=page.getByRole('button',{name:'Find a place'})
          await page.goto(trip)
          await open.press('Enter')
          const busy=tools.getByRole('button',{name:'Busy areas',exact:true})
          await expect(busy).toBeEnabled()
          await busy.press('Enter')
          const places=tools.getByRole('button',{name:'Places to find'})
          await expect(places).toBeVisible()
          await page.setViewportSize(width===568?{width:320,height:568}:{width,height:width===320?568:width===390?844:800})
          await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',size)
          await settle(page)
          await page.waitForTimeout(600)
          if(width===568){
            await page.setViewportSize({width,height:320})
            await settle(page)
            await page.waitForTimeout(600)
          }
          const data: Record<string, unknown>={}
          const record=async(name:string,which:Locator)=>{
            for(const colorScheme of ['light','dark'] as const) {
              await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
              await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
              await settle(page)
              const label=[name,size,width,colorScheme].join('-')
              const box = await visible(which)
              data[label]={...box,room:await page.getByRole('tabpanel').evaluate((el)=>el.clientHeight)}
              writeFileSync(dir+'/'+width+'-'+size+'.json',JSON.stringify(data))
              await page.screenshot({path:dir+'/'+label+'.png',animations:'disabled'})
              if (stage==='after') {
                expect.soft(box.active,label).toBe(true)
                expect.soft(box.middle,label).toBe(true)
              }
            }
          }
          await record('busy',busy)
          await places.focus()
          await settle(page)
          await record('choice',places)
          await page.keyboard.press('Escape')
          await expect(tools).toHaveCount(0)
          await expect(open).toBeFocused()
          await page.waitForTimeout(500)
          await record('closed',open)
          if(width===568)return
          await expect.poll(()=>page.getByRole('tabpanel').evaluate(el=>el.clientHeight)).toBeGreaterThan(47)
          const stop=page.locator('.open-day__stops button').first()
          await stop.press('Enter')
          await expect(page.getByRole('dialog')).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(stop).toBeFocused()
        })
      }
    })
  }
}

if(process.env.CHECK_USUAL) {
  test.describe('Folder with the keyboard',()=>{
    test.use({hasTouch:false})
    for(const frozen of [false,true])test('Folder with '+(frozen?'a fixed clock':'a running clock'),async({page})=>{
      if(frozen)await page.clock.setFixedTime(new Date('2027-05-13T12:30:00Z'))
      await page.route(/^https:/,route=>route.abort())
      await page.goto('/import')
      const tab=page.getByRole('group',{name:'Where the trip comes from'}).getByRole('button',{name:'Folder',exact:true})
      await tab.waitFor()
      await settle(page)
      await tab.press('Enter')
      await settle(page)
      const pressed=await tab.getAttribute('aria-pressed')
      writeFileSync('pictures/focus/folder-'+(frozen?'fixed':'real')+'.json',JSON.stringify({pressed,tree:await page.locator('body').ariaSnapshot()}))
      if(!frozen)await expect(page.locator('.drop-tab')).toBeVisible()
    })
  })
}
