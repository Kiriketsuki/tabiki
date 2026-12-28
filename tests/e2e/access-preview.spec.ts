/** Compare the same three parts with the app before the change. */
import { test, expect, type Page, type Locator } from '@playwright/test'
import { mkdirSync,writeFileSync } from 'node:fs'
import { instantAt } from '@/shared/clock'
import { fillPhone,phone,trip } from '@test/helpers/filled-trip'
import { previewSample, stubNetwork } from '@test/helpers/real-database'
test.use({...phone,reducedMotion:'reduce'})
test.skip(({browserName})=>browserName!=='chromium','The two builds run in Chromium.')
test.describe.configure({retries:0,timeout:180_000})
const widths=[320,390,565]
const sizes=[100,200,312]
async function settle(page:Page) {
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
    for(const effect of document.getAnimations())if(effect instanceof CSSTransition)effect.finish()
  })
}
async function shots(page:Page, stage:string, label:string, target:Locator, detail:Locator, center=false){
  const dir='pictures/preview/'+stage
  mkdirSync(dir,{recursive:true})
  await target.waitFor()
  const samples:Record<string,unknown>={}
  for(const colorScheme of ['light','dark'] as const) {
    await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
    await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
    for(const width of widths){
      await page.setViewportSize({width,height:width===320?568:width===390?844:800})
      for(const size of sizes){
        const name=[label,size,width,colorScheme].join('-')
        await page.evaluate(s=>document.documentElement.style.fontSize=s+'%',size)
        await settle(page)
        await target.evaluate((el,center)=>el.scrollIntoView({block:center?'center':'start',behavior:'instant'}),center)
        await settle(page)
        await settle(page)
        await page.screenshot({path:dir+'/'+name+'.png',animations:'disabled'})
        const facts=await detail.evaluateAll(elements=>elements.map(el=>{
          const box=el.getBoundingClientRect()
          const range=document.createRange()
          const nodes=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
          const split:string[]=[]
          for(let node=nodes.nextNode();node;node=nodes.nextNode()){
            for(const item of (node.textContent??'').matchAll(/\S+/g)){
              range.setStart(node,item.index)
              range.setEnd(node,item.index+item[0].length)
              const boxes=[...range.getClientRects()]
              if(new Set(boxes.map(b=>b.top)).size>1)split.push(item[0])
            }
          }
          return {kind:el.classList[0],name:el.textContent?.trim().slice(0,32),x:box.x,right:box.right,y:box.y,width:box.width,height:box.height,split}
        }))
        samples[name]=facts
        writeFileSync(dir+'/'+label+'.json',JSON.stringify(samples))
        if(label==='next-mark'&&size===312&&width===320){
          const ring=facts.find(v=>v.kind==='stop__ring')!
          const start=facts.find(v=>v.kind==='stop__start')!
          if(stage==='before')expect.soft(ring.right).toBeGreaterThan(start.x)
          else expect.soft(ring.right).toBeLessThanOrEqual(start.x)
        }
        if(label!=='next-mark'&&size===312&&width===320){
          const split=facts.flatMap(v=>v.split)
          if(stage==='before')expect.soft(split.length).toBeGreaterThan(0)
          else expect.soft(split).toEqual([])
        }
      }
    }
  }
  await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
  await page.setViewportSize(phone.viewport)
}
for(const [stage,port] of [['before',4174],['after',4173]] as const){
 test.describe(stage,()=>{
  test.use({baseURL:'http://127.0.0.1:'+port})
  test.beforeEach(()=>{if(!process.env.CHECK_USUAL)throw Error('The other build is missing.')})
  test('a day in the preview and its times',async({page})=>{
    await stubNetwork(page)
    await previewSample(page)
    const root=page.locator('.import-check')
    const day=root.locator('.paper-row').first()
    await shots(page,stage,'day-name',day,day.locator('bdi, strong'))
    await day.press('Enter')
    await shots(page,stage,'day-times',root.locator('.stop-row').first(),root.locator('.stop-row__time, .free-time > small:first-child'))
  })
  test('the ring beside the next time',async({page})=>{
    await fillPhone(page)
    await page.clock.setFixedTime(instantAt('2027-05-13','13:30','Europe/Lisbon'))
    await page.goto(trip)
    const next=page.locator('.stop[data-mark="next"]')
    await shots(page,stage,'next-mark',next.locator('.stop__start'),next.locator('.stop__ring,.stop__start'),true)
  })
 })
}
