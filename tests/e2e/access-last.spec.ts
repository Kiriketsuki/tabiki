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

if (!process.env.CHECK_USUAL) {
  const sheet='pictures/first-digit'
  mkdirSync(sheet,{recursive:true})
  for(const [width,height] of [[320,568],[390,844],[565,800]]){
   test('keep the next time on the page when text changes at '+width,async({page,browserName})=>{
    await fillPhone(page)
    await page.setViewportSize({width,height})
    await page.clock.setFixedTime(instantAt('2027-05-13','13:30','Europe/Lisbon'))
    await page.goto(trip)
    const stop=page.locator('.stop[data-mark="next"]')
    const start=stop.locator('.stop__start')
    await start.waitFor()
    const rows:unknown[]=[]
    const get=async(style:string,size:number,when:string)=>{
      const info=await start.evaluate(e=>{
        const stop=e.closest('.stop')!,words=e.closest('.stop__words')!
        const ring=stop.querySelector('.stop__ring')!.getBoundingClientRect()
        const {left,right,width}=e.getBoundingClientRect()
        return {font:getComputedStyle(e).fontSize,word:words.clientWidth,wide:stop.scrollWidth-stop.clientWidth,start:Math.round(left),end:Math.round(right),time:Math.round(width),hit:ring.right>left+.5,fit:right<=innerWidth+1}
      })
      rows.push({style,size,when,...info})
    }
    for(const [style,sheetText] of [
      ['live',''],
      ['atRow',`.stop{container-type:inline-size!important}.stop__words{container-type:normal!important}.stop[data-mark="next"] .stop__start{font-size:min(2rem,calc(.42 * (100cqi - var(--column) - var(--paper-gap))))!important}`],
      ['atWhen',`.stop__words{container-type:normal!important}.stop__when{container-type:inline-size!important}`],
      ['atWords',`.stop__words{container-type:normal!important}.stop__when{width:100%;container-type:inline-size!important}.stop[data-mark="next"] .stop__start{font-size: min(2rem,42cqi)!important}`],
    ]){
      if(style!=='live'&&(width!==320||browserName!=='firefox'))continue
      const node=sheetText?await page.addStyleTag({content:sheetText}):null
      for(const size of [100,200,312]) {
        await page.evaluate(size=>document.documentElement.style.fontSize=size+'%',size)
        await settle(page)
        await get(style,size,'layout')
        await page.waitForTimeout(700)
        await get(style,size,'later')
        await start.evaluate(e=>e.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'}))
        await settle(page)
        await get(style,size,'scroll')
        if(style==='live'){
          for (const colorScheme of ['light','dark'] as const) {
            await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
            await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
            await settle(page)
            await page.screenshot({path:sheet+'/'+[width,size,colorScheme].join('-')+'.png',animations:'disabled'})
            await get(style,size,colorScheme)
          }
        }
      }
      if(node)await node.evaluate(n=>n.parentNode?.removeChild(n))
    }
    writeFileSync(sheet+'/'+width+'.json',JSON.stringify(rows))
   })
  }
}
