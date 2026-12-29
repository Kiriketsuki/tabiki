/** A separate walk by key and a walk by the roles and names in the tree. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { test, expect, type Locator, type Page } from '@playwright/test'
import { trip, phone } from '@test/helpers/filled-trip'
import { stubNetwork } from '@test/helpers/real-database'
import { DAYS, sevenDaysZip } from '@test/phone/seven-days'
import { sampleTrip } from '@test/helpers/sample-trip'
import { instantAt } from '@/shared/clock'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ retries: 0, timeout: 300_000 })
const root='pictures/other-weeks'
mkdirSync(root, {recursive:true})
const data=sampleTrip()
const snap=(p:Page)=>p.locator('body').ariaSnapshot()
const save=(name:string, value:unknown)=>writeFileSync(root+'/'+name+'.json',JSON.stringify(value,null,2))
async function tabTo(page:Page, target:Locator, log:string[], label:string) {
  await target.waitFor()
  for(let n=0;n<100;n++){
    const reached=await target.evaluate(e=>e===document.activeElement)
    await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    const check=()=>page.evaluate(()=>{
      const e=document.activeElement
      if(!e||e===document.body)return ''
      const map=e.tagName==='CANVAS'?e.closest('[data-trip-map-surface]'):null
      const frame=map?.querySelector('.trip-map-surface__frame')
      const style=getComputedStyle(frame??e)
      // The time, unlike the middle of a long name, must show at the start of each stop.
      const start=e.classList.contains('stop')?e.querySelector('.stop__start'):null
      const title=e.classList.contains('open-day__rename')?e.querySelector('bdi')?.getClientRects()[0]:null
      const box=start?.getBoundingClientRect()??title??e.getBoundingClientRect()
      const x=Math.max(0,box.left)+Math.max(0,Math.min(innerWidth,box.right)-Math.max(0,box.left))/2
      const y=Math.max(0,box.top)+Math.max(0,Math.min(innerHeight,box.bottom)-Math.max(0,box.top))/2
      let seen=(start??map??e).contains(document.elementFromPoint(x,y))
      if(map && frame && e.closest('.open-day__map')){
        // A pin belongs to the map. Check both ends and both sides of its focus line.
        const r=frame.getBoundingClientRect()
        seen=seen&&[r.left+7,r.right-7].every(side=>[r.top+7,r.bottom-7].every(end=>map.contains(document.elementFromPoint(side,end))))
      }
      const name=e.getAttribute('aria-label')??e.textContent?.trim().slice(0,34)??''
      return [e.tagName,name,seen?'':'covered',style.outlineStyle!=='none'&&parseFloat(style.outlineWidth)>=2?'':'no outline'].join(' ').trim()
    })
    let state=await check()
    if(/no outline|covered/.test(state)){
      await page.waitForTimeout(450)
      state=await check()
      if(/no outline|covered/.test(state)){
        const problem=log.filter(e=>/no outline|covered/.test(e)).length
        if(problem<4)await page.screenshot({path:root+'/'+test.info().title.replaceAll(' ','-')+'-'+label+'-'+problem+'-focus.png'})
      }
    }
    if(state)log.push(state)
    if(reached)return
    await page.keyboard.press('Tab')
  }
  throw new Error('No Tab reaches '+String(target))
}

const cases=[
 ['double','keys',320,568,200,'light','more'],
 ['spoken','names',320,568,312,'dark','more'],
 ['largest','keys',320,568,312,'dark','no-preference'],
 ['side','keys',664,320,100,'light','no-preference'],
 ['fold','keys',717,800,100,'dark','no-preference'],
 ['tablet','keys',1024,768,100,'light','more'],
 ['forced','keys',390,664,100,'dark','no-preference'],
] as const
for(const [id,by,width,height,size,colorScheme,contrast] of cases){
  test('each day at '+id,async({page,browserName})=>{
    test.skip(browserName!=='chromium'&&!['double','spoken','largest','side'].includes(id),'Chromium checks the other screen sizes and forced colours')
    await page.setViewportSize({width,height})
    await page.emulateMedia({colorScheme,contrast,reducedMotion:'reduce',forcedColors:id==='forced'?'active':'none'})
    await page.addInitScript(n=>{
      document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.fontSize=n+'%'},{once:true})
    },size)
    await stubNetwork(page)
    page.setDefaultTimeout(12_000)
    await page.goto('/import')
    await page.locator('input[type=file]').setInputFiles({name:'sample.zip',mimeType:'application/zip',buffer:sevenDaysZip()})
    await page.getByRole('button',{name:'Import',exact:true}).click()
    await page.waitForURL(/\/trips\/portugal/)
    let failed=false
    for(const day of DAYS){
      const label=id+'-'+day.number
      const log:string[]=[]
      const answers:string[]=[]
      const press=async (target:Locator)=>{
        if(by==='keys'){
          await tabTo(page,target,log,label)
          await page.keyboard.press('Enter')
        }else{
          log.push((await target.ariaSnapshot()).split('\n')[0])
          await target.press('Enter')
        }
      }
      try{
        await page.clock.setFixedTime(instantAt(day.date,day.time,'Europe/Lisbon'))
        await page.goto(trip+'/today')
        const next=page.getByRole('region',{name:day.stop,exact:true})
        await next.waitFor()
        const today=await snap(page)
        save(label+'-today',today)
        const device=await page.evaluate(()=>({font:getComputedStyle(document.documentElement).fontSize,w:innerWidth,h:innerHeight,contrast:matchMedia('(prefers-contrast: more)').matches,forced:matchMedia('(forced-colors: active)').matches,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,dark:matchMedia('(prefers-color-scheme: dark)').matches}))
        save(label+'-device',device)
        if(!device.reduce || device.w!==width || device.h!==height || Math.abs(parseFloat(device.font)-16*size/100)>0.3 || device.forced!==(id==='forced') || (contrast==='more'&&!device.contrast))answers.push('Check size or colour '+JSON.stringify(device))
        const shown=await next.ariaSnapshot()
        for(const fact of [day.start,day.stop,day.address,day.code]){
          if(!shown.includes(fact))answers.push('Missing on Today '+fact)
        }
        await press(page.getByRole('link',{name:'Plan',exact:true}))
        const plan=page.getByRole('tabpanel',{name:'plan',exact:true})
        await plan.waitFor()
        const date=data.days.find(d=>d.date===day.date)!
        const stops=data.items.filter(i=>i.day_id===date.id).sort((a,b)=>a.sort_order-b.sort_order)
        const opened=plan.getByRole('button',{name:'Close this day'})
        await opened.waitFor()
        const spoken=await plan.ariaSnapshot()
        save(label+'-plan',spoken)
        let position=-1
        for(const [index,stop] of stops.entries()){
          const at=spoken.indexOf(stop.name,position+1)
          if(at<=position)answers.push('Missing or out of order '+stop.name)
          else position=at
          const row=plan.getByRole('button',{name:new RegExp('^'+(index+1)+' .*'+stop.name.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&'))})
          const words=await row.ariaSnapshot()
          for(const fact of [stop.name,stop.time_start,stop.time_end]){
            if(fact&&!words.includes(fact))answers.push('Missing from row '+fact)
          }
          await press(row)
          const dialog=page.getByRole('dialog',{name:stop.name,exact:true})
          await dialog.getByRole('button',{name:'Close'}).waitFor()
          const details=await dialog.ariaSnapshot()
          save(label+'-'+stop.id,details)
          if(stop.location?.name&&!details.includes(stop.location.name))answers.push('Missing place '+stop.location.name)
          if(by==='keys'){
            if(!await dialog.evaluate(e=>e.contains(document.activeElement)))answers.push('Focus outside '+stop.name)
            await page.keyboard.press('Escape')
          }else await press(dialog.getByRole('button',{name:'Close'}))
          await expect(dialog).toHaveCount(0)
          if(by==='keys')await expect(row).toBeFocused()
        }
        const tab=page.getByRole('tab',{name:'plan',exact:true})
        answers.push('Reached '+stops.length+' stops')
        if(by==='keys'){
          await tabTo(page,tab,log,label)
          await page.keyboard.press('ArrowRight')
          await expect(page.getByRole('tab',{name:'bookings',selected:true})).toBeVisible({timeout:2000})
          await page.keyboard.press('End')
          await expect(page.getByRole('tab',{name:'budget',selected:true})).toBeFocused()
          await page.getByRole('tabpanel',{name:'budget'}).getByRole('button',{name:/^(Change|Set up budget)$/}).waitFor()
          await page.keyboard.press('ArrowLeft')
          await expect(page.getByRole('tab',{name:'bookings',selected:true})).toBeFocused()
        }else {
          await press(page.getByRole('tab',{name:'budget',exact:true}))
          await page.getByRole('tabpanel',{name:'budget'}).getByRole('button',{name:/^(Change|Set up budget)$/}).waitFor()
          await press(page.getByRole('tab',{name:'bookings',exact:true}))
        }
        answers.push('Reached Budget')
        const bookings=page.getByRole('tabpanel',{name:'bookings',exact:true})
        await press(bookings.getByRole('button',{name:new RegExp(day.booking)}).first())
        await page.getByRole('heading',{name:day.booking,exact:true}).waitFor()
        const booked=await snap(page)
        save(label+'-booking',booked)
        if(!booked.includes(day.code))answers.push('Missing booking code')
        answers.push('Reached '+stops.length+' stops and the booking')
      } catch(error){
        answers.push(String(error).slice(0,660))
        save(label+'-error',await snap(page))
      } finally{
        save(label,{answers,log})
        if(answers.some(a=>!a.startsWith('Reached '))||!answers.some(a=>a.includes('and the booking'))||log.some(a=>/no outline|covered/.test(a)))failed=true
        console.log(label,answers.filter(a=>a.startsWith('Reached ')),log.filter(a=>/no outline|covered/.test(a)).length)
      }
    }
    expect(failed).toBe(false)
  })
}
