/** A one-time survey of the screens from sets fourteen and fifteen. */
import { mkdirSync, writeFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { test, expect, type Page, type Locator } from '@playwright/test'
import { fillPhone, phone, trip } from '@test/helpers/filled-trip'
import { failFrame } from '@test/helpers/fail-frame'
import { twoCodes } from '@test/helpers/import-values'
import { previewSample, stubNetwork } from '@test/helpers/real-database'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { instantAt } from '@/shared/clock'

test.use({ ...phone, reducedMotion: 'reduce' })
test.describe.configure({ timeout: 120_000, retries: 0 })
test.beforeEach(({page})=>{page.setDefaultTimeout(15000)})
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

test('the same update after a slow page and a lost signal',async({page:p})=>{
  await stubNetwork(p)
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

  const words='A new version of Tabiki is ready.'
  let release=()=>{}
  const wait=new Promise<void>(done=>release=done)
  await p.route(/\/assets\/ImportView.*\.js/,async route=>{
    await wait
    await route.continue()
  })
  await p.goto('/')
  await expect(p.getByText('Your trips',{exact:true})).toBeVisible()
  const log=await observe(p)
  await p.evaluate(()=>window.dispatchEvent(new Event('update-ready')))
  const text=p.getByText(words,{exact:true})
  const action=button(p,'Update')
  await expect(text).toBeVisible()
  await expect(action).toBeEnabled()
  const bar=p.locator('.page-notice__bar')
  // Wait for the letters. Their width decides if the notice needs another line.
  await settle(p)
  const first=await bar.boundingBox()
  const line=p.locator('.page-notice [aria-live="polite"]')
  await expect(line).toHaveText(words)
  const firstLine=await line.elementHandle()
  const point=async (name:string)=>{
    await settle(p)
    const info={name,live:await line.innerText(),same:await line.evaluate((el,first)=>el===first,firstLine),box:await bar.boundingBox(),messages:await log.jsonValue()}
    keep('same-update-'+name+'-events',info)
    console.log(name+' update count '+info.messages.filter(row=>row[2]===words).length+' same line '+info.same+' box '+JSON.stringify(info.box))
    await p.screenshot({path:out+'/same-update-'+name+'.png'})
    expect.soft(info.messages.filter(row=>row[2]===words).length,name).toBe(1)
    expect.soft(info.same,name).toBe(true)
    if(name!=='first')expect.soft(info.live,name).toBe('')
    await expect(text).toBeVisible()
    await expect(action).toBeEnabled()
  }
  await point('first')
  try {
    await choose(p,/New trip or import/)
    await choose(p,'Import a trip')
    await expect(line).toHaveText('Loading…')
  }finally{release()}
  await expect(p.locator('.import-flow')).toBeVisible()
  await expect(text).toBeVisible()
  await point('slow')
  const signal=(up:boolean)=>p.evaluate(online=>{
    Object.defineProperty(navigator,'onLine',{value:online,configurable:true})
    window.dispatchEvent(new Event(online?'online':'offline'))
  },up)
  await signal(false)
  await expect(text).toHaveCount(0)
  await signal(true)
  await expect(text).toBeVisible()
  await point('signal')
  await expect(bar).toBeVisible()
  expect.soft(await bar.boundingBox()).toEqual(first)
})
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
  if (test.info().project.name==='chromium') {
    for (const width of [320,390,565]) {
      await page.setViewportSize({width,height:width===320?568:width===390?844:800})
      for (const size of [100,200,312]) {
        await page.evaluate(n=> document.documentElement.style.fontSize=n+'%',size)
        for (const colorScheme of ['light','dark'] as const) {
          await page.emulateMedia({colorScheme, reducedMotion:'reduce'})
          await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
          await settle(page)
          const label=[name,size,width,colorScheme].join('-')
          await page.screenshot({path:out+'/'+label+'.png',animations:'disabled'})
        }
      }
    }
    await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
    await page.setViewportSize(phone.viewport)
    await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'})
  }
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
async function biggest(page:Page){
  await page.setViewportSize({width:320,height:568})
  await page.evaluate(()=>document.documentElement.style.fontSize='312%')
  await settle(page)
}
async function focusHere(page:Page){
  await settle(page)
  return page.evaluate(()=>{
    const e=document.activeElement as HTMLElement
    const rect=e.getBoundingClientRect()
    const pt=(y:number)=>e.contains(document.elementFromPoint(rect.x+rect.width/2,y))
    return {node:e.tagName,label:e.getAttribute('aria-label')||e.textContent?.trim().slice(0,55),active:e.matches(':focus-visible'),
      y:rect.top,bottom:rect.bottom,head:pt(rect.top+3),middle:pt(rect.top+rect.height/2),tail:pt(rect.bottom-3)}
  })
}
for(const name of ['licences','licence','licence-none','licence-failed']){
  test(name,async({page})=>{
    const open=await appSettings(page,name==='licence-failed')
    await open.press('Enter')
    const heading=page.getByRole('heading',{name:'Open source licences'})
    await expect(heading).toBeVisible()
    const back=button(page,'Back to Settings')
    const steps=[await focusHere(page)]
    const path: Record<string,unknown[]>={}
    async function pathOfFocus(side:string, count:number){
      const rows=path[side]=[await focusHere(page)]
      for(let i=0;i<count;i++){
        await page.keyboard.press('Tab')
        rows.push(await focusHere(page))
      }
      keep(name+'-path',path)
    }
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
    if(name==='licences'||name==='licence-failed')await pathOfFocus('in',3)
    await measure(page,name)
    await biggest(page)
    await page.screenshot({path:out+'/'+name+'-grown.png'})
    if(name==='licence'||name==='licences'){
      const field=page.getByRole('searchbox',{name:'Find a part or licence'})
      await field.focus()
      await page.keyboard.press('Tab')
      steps.push(await focusHere(page))
      await page.screenshot({path:out+'/'+name+'-target.png'})
      if(name==='licence'){
        await page.locator('.licences__terms').scrollIntoViewIfNeeded()
        await page.screenshot({path:out+'/'+name+'-terms.png'})
      }
    }
    await back.press('Enter')
    await expect(open).toBeVisible()
    steps.push(await focusHere(page))
    keep(name+'-events',steps)
    await pathOfFocus('out',2)
    if(name==='licences'){
      await open.press('Enter')
      await expect(heading).toBeVisible()
      await expect(page.locator('summary')).toHaveCount(2)
      await pathOfFocus('large',3)
      await page.goBack()
      await expect(open).toBeVisible()
      await pathOfFocus('back',2)
    }
  })
}
test('delete-all',async({page})=>{
  await fillPhone(page)
  await page.goto('/')
  await page.getByRole('link',{name:'Settings'}).press('Enter')
  const trigger=button(page,'Delete all trips')
  const safe=button(page,'Keep my trips')
  const question=page.getByRole('group',{name:'Delete all trips?'})
  await trigger.press('Enter')
  await expect(safe).toBeFocused()
  await expect(question).toBeVisible()
  await measure(page,'delete-all')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await biggest(page)
  const events=[]
  for(const action of ['Escape','Keep','Back']){
    await trigger.press('Enter')
    await expect(safe).toBeFocused()
    await expect(question.getByRole('button',{name:'Delete all trips'})).toBeEnabled()
    await settle(page)
    events.push(await focusHere(page))
    await page.screenshot({path:out+'/keep-'+action+'.png'})
    if(action==='Escape')await page.keyboard.press('Escape')
    else if(action==='Back')await page.goBack()
    else await page.keyboard.press('Enter')
    events.push(await focusHere(page))
    keep('delete-all-events',events)
    await expect(trigger).toBeFocused()
    await expect(question).toHaveCount(0)
  }
})
test('skipped-value',async({page})=>{
  await stubNetwork(page)
  await previewSample(page,twoCodes)
  const start=button(page,'Import')
  const warning=button(page,/^1 thing to check/)
  await expect(start).toBeEnabled()
  await warning.press('Enter')
  const issue=page.getByRole('listitem').filter({hasText:'line 28'})
  await expect(issue).toContainText('Tabiki will skip the price of a booking on line 28.')
  await expect(issue).toContainText('trip.trkip')
  await measure(page,'skipped-value')
  await biggest(page)
  await warning.focus()
  await page.screenshot({path:out+'/skipped-control.png'})
  const events=[await focusHere(page)]
  for(let i=0;i<3;i++){
    await page.keyboard.press('Tab')
    events.push(await focusHere(page))
  }
  keep('skipped-value-events',events)
  await issue.scrollIntoViewIfNeeded()
  await page.screenshot({path:out+'/skipped-detail.png'})
})

for(const name of ['fixed-time','backup-words','add-actions']){
  test(name,async({page})=>{
    await fillPhone(page)
    await clock(page,'2027-05-10','12:40')
    await page.goto(name==='backup-words'?'/settings':trip+'/today')
    if(name==='add-actions')await choose(page,'Add a stop')
    const target=name==='fixed-time'
       ?page.locator('.today-row').filter({hasText:'Fixed'}).first()
       :name==='backup-words'
         ?button(page,'Back up everything')
         :page.locator('[role=dialog] .paper-actions,dialog[open] .paper-actions').first()
    await target.waitFor()
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await measure(page,name)
  })
}

type Check=(name:string,target:Locator)=>Promise<void>
type Group=(page:Page,check:Check)=>Promise<void>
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
for(const kind of ['point','route'] as const){
  test('First key after a click on '+kind,async({page})=>{
    await fillPhone(page)
    await mapWindow(kind)(page,async(_,card)=>{
      await expect(card).toBeVisible()
      const answers=[]
      for(const key of ['','Shift+Tab','Tab','Shift+Tab']){
        if(key)await page.keyboard.press(key)
        await settle(page)
        await page.waitForTimeout(220)
        const step=await card.evaluate(card=>{
          const el=document.activeElement as HTMLElement
          const box=el.getBoundingClientRect()
          return {inCard:card.contains(el),name:el.getAttribute('aria-label')||el.textContent?.slice(0,20),focus:el.matches(':focus-visible'),line:getComputedStyle(el).outline,hits:el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))}
        })
        answers.push({key,...step})
        keep(kind+'-focus-events',answers)
        if(answers.length===2||answers.length===3)
           await page.screenshot({path:out+'/'+kind+'-focus-'+answers.length+'.png',animations:'disabled'})
      }
    })
  })
}

test('report',async({page})=>{
  await fillPhone(page)
  const open=button(page,'Make a report')
  await expect(open).toBeEnabled()
  await open.press('Enter')
  const dialog=page.getByRole('dialog',{name:'Make a report'})
  const file=dialog.getByRole('region',{name:'Report file'})
  await expect(file).toBeVisible()
  await measure(page,'report')
  const events=[]
  for(const [w,h,z] of [[390,664,100],[320,568,200],[320,568,312],[568,320,312]]){
    await page.setViewportSize({width:w,height:h})
    await page.evaluate(n=>document.documentElement.style.fontSize=n+'%',z)
    await settle(page)
    const details=()=>file.evaluate(el=>{
      const r=el.getBoundingClientRect()
      const shown=(y:number)=>el.contains(document.elementFromPoint(r.x+r.width/2,y))
      const box=el.closest('.paper-body')!
      const window=el.closest('dialog')!
      return {active:el===document.activeElement,target:document.activeElement?.tagName,whole:r.height,top:shown(r.top+1),end:shown(r.bottom-1),wide:box.scrollWidth-box.clientWidth,dialog:window.scrollWidth-window.clientWidth,scroll:box.scrollTop,position:window.scrollTop}
    })
    await dialog.getByLabel('What happened?').press('Tab')
    await settle(page)
    const first=await details()
    const path=out+'/report-'+w+'-'+z+'-'
    await page.screenshot({path:path+'first.png'})
    await page.keyboard.press('End')
    await page.waitForTimeout(650)
    const end=await details()
    await page.screenshot({path:path+'end.png'})
    await page.keyboard.press('Home')
    await page.waitForTimeout(650)
    const start=await details()
    events.push([w,z,first,end,start])
    keep('report-events',events)
  }
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
})
test('frame-failed',async({page})=>{
  await fillPhone(page)
  await failFrame(page)
  await page.goto('/settings')
  await expect(page.getByRole('heading',{name:'Tabiki could not open this page.'})).toBeVisible()
  await measure(page,'frame-failed')
  const open=button(page,'Make a report')
  await expect(open).toBeEnabled()
  await open.press('Enter')
  await expect(page.getByRole('region',{name:'Report file'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
})
