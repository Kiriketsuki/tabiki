/** How much of the next control can I read? Start at the day heading. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { test, type Page } from '@playwright/test'
import { trip, phone } from '@test/helpers/filled-trip'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { stubNetwork } from '@test/helpers/real-database'
import { DAYS, sevenDaysZip } from '@test/phone/seven-days'
import { instantAt } from '@/shared/clock'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ retries: 0, timeout: 100_000 })
const root='pictures/focus-day'
mkdirSync(root, {recursive:true})

async function see(page:Page) {
  await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  return page.evaluate(()=>{
    const a=document.activeElement as HTMLElement
    const p=document.querySelector<HTMLElement>('.trip-detail__body[role=tabpanel]')??document.querySelector<HTMLElement>('[role=tabpanel]')!
    const t=document.querySelector<HTMLElement>('.trip-detail')!
    const where=(e:Element|null)=>{
      if(!e)return null
      const b=e.getBoundingClientRect()
      return [b.x,b.y,b.width,b.height].map(Math.round)
    }
    const sample=(e:Element|null)=>{
      if (!e)return null
      const b=e.getBoundingClientRect()
      const hits:number[]=[]
      const blockers=new Set<string>()
      for(let y=Math.max(1,Math.ceil(b.top)+1);y<Math.min(innerHeight,b.bottom-1);y+=2) {
        const point=document.elementFromPoint(b.left+b.width/2,y)
        if(!e.contains(point))blockers.add(point?.classList[0]??point?.tagName??'empty')
        else hits.push(y)
      }
      return [hits[0]??null, hits.at(-1)??null,hits.length*2,Array.from(blockers).join(' ')]
    }
    const first=a.querySelector('.stop__start')
    const name=a.querySelector('.stop__name,bdi')
    const outline=getComputedStyle(a)
    return {
      tag:a.tagName,id:a.classList[0],part:(a.getAttribute('aria-label')??a.innerText??'').trim().slice(0,28),
      b:where(a),hit:sample(a),first:where(first),read:sample(first),name:where(name),visible:sample(name),
      ink:[outline.outline,outline.outlineOffset],panel:where(p),inner:p?.scrollTop,outer:t?.scrollTop,
      head:where(document.querySelector('.open-day__line')),title:where(document.querySelector('.open-day__head')),
      map:where(document.querySelector('.open-day__map')),
    }
  })
}
const cases=[[320,568,312],[390,844,312],[565,800,312],[320,568,200],[390,844,200],[565,800,200],[664,320,100],[390,664,100],[320,568,100],[565,800,100],[568,320,200]] as const
for (const [stage,port] of [['before',4174],['after',4173]] as const) {
  if (stage==='before'&&!process.env.CHECK_USUAL) continue
  test.describe('day '+stage,()=>{
    if(process.env.CHECK_USUAL)test.use({baseURL:'http://127.0.0.1:'+port})
    for (const [width,height,size] of cases) {
      if(![320,390,565].includes(width))continue
      test('keep the date of a long day at '+width+' and '+size,async({page})=>{
        await page.setViewportSize({width,height})
        await page.addInitScript(n=>{
          document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.fontSize=n+'%'},{once:true})
        },size)
        await stubNetwork(page)
        await installSeededDb(page,seedOf(sampleTrip()))
        await page.clock.install({time:instantAt('2027-05-01','13:30','Europe/Lisbon')})
        await page.goto('/trips/portugal-sample')
        const choose=page.getByRole('button',{name:/^Day 2\b/})
        await choose.waitFor({state:'attached'})
        await page.evaluate(()=>document.fonts.ready)
        await page.waitForTimeout(350)
        const panel=page.getByRole('tabpanel')
        if(stage==='before'&&width===320&&size===312){
          const available=await panel.evaluate(el=>el.clientHeight)
          if(available===0){
            for(const colorScheme of ['light','dark'] as const){
              await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
              await page.waitForTimeout(200)
              const prefix=['pictures/river/'+stage,width,size,colorScheme,'blocked'].join('-')
              await page.screenshot({path:prefix+'.png'})
              writeFileSync(prefix+'.json',JSON.stringify({...await see(page),blocked:true}))
            }
            return
          }
        }
        await choose.tap({timeout:8000})
        const stops=page.locator('.open-day__stops button')
        await stops.first().waitFor()
        await page.evaluate(()=>document.fonts.ready)
        await page.waitForTimeout(350)
        for(const [part,stop] of [['first',stops.first()],['last',stops.last()]] as const) {
          await stop.scrollIntoViewIfNeeded()
          for(const colorScheme of ['light','dark'] as const) {
            await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
            await page.waitForTimeout(200)
            const prefix=['pictures/river/'+stage,width,size,colorScheme,part].join('-')
            await page.screenshot({path:prefix+'.png'})
            writeFileSync(prefix+'.json',JSON.stringify(await see(page)))
          }
        }
      })
    }
    for (const [width,height,size] of cases) test('focus at '+width+' by '+height+' text '+size,async({page,browserName})=>{
      test.skip(browserName!=='chromium'&&![320,664,568].includes(width),'See all widths in Chromium')
      await page.setViewportSize({width,height})
      await page.addInitScript(n=>{
        document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.fontSize=n+'%'},{once:true})
      },size)
      await stubNetwork(page)
      await page.goto('/import')
      await page.locator('input[type=file]').setInputFiles({name:'sample.zip',mimeType:'application/zip',buffer:sevenDaysZip()})
      await page.getByRole('button',{name:'Import',exact:true}).click()
      await page.waitForURL(/\/trips\/portugal/)
      for(const [day,colorScheme] of [[DAYS[6],'dark'],[DAYS[6],'light'],[DAYS[0],'dark']] as const) {
        if(browserName!=='chromium'&&colorScheme==='light')continue
        await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
        const prefix=[root+'/'+stage,width,size,day.number,colorScheme].join('-')
        await page.clock.setFixedTime(instantAt(day.date,day.time,'Europe/Lisbon'))
        await page.goto(trip+'/today')
        await page.getByRole('region',{name:day.stop,exact:true}).waitFor()
        await page.getByRole('link',{name:'Plan',exact:true}).press('Enter')
        const plan=page.getByRole('tabpanel',{name:'plan',exact:true})
        const opened=plan.getByRole('button',{name:'Close this day'}).first()
        await opened.waitFor()
        await page.evaluate(()=>document.fonts.ready)
        await page.waitForTimeout(350)
        await opened.focus()
        const rows:unknown[]=[]
        let stops=0
        const shot=async (s:string)=>page.screenshot({path:prefix+'-'+s+'.png'})
        for(let i=0;i<16&&stops<2;i++){
          await page.keyboard.press('Tab')
          const row=await see(page)
          rows.push(row)
          if(row.id==='open-day__rename')await shot('name')
          if(row.tag==='CANVAS')await shot('map')
          if(row.id==='stop'){stops++;await shot('stop'+stops)}
        }
        if(stops===2) {
          await page.keyboard.press('Shift+Tab')
          rows.push({...await see(page),back:true})
          await shot('return')
          await page.keyboard.press('ArrowDown')
          await page.waitForTimeout(300)
          rows.push({...await see(page),down:true})
        }
        writeFileSync(prefix+'.json',JSON.stringify(rows))
      }
    })
  })
}
