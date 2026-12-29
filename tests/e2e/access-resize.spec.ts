/** Check focus on a plan opened from the test backup, after Settings scrolled. */
import {mkdirSync,writeFileSync} from 'node:fs'
import {expect,test} from '@playwright/test'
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
            return {box:[b.y,b.height].map(Math.round),visible:[at(b.top+1),at(b.top+b.height/2),at(b.bottom-1)]}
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
        expect.soft(time.time?.visible[1]).toBe(true)
        if(size===100)expect.soft(map.outer).toBe(0)
      }
    }
   })
  }
 })
}
