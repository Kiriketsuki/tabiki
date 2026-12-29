/** Measure the screens shown by the existing test double for the group. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { phone } from '@test/helpers/filled-trip'
const out='pictures/access'
mkdirSync(out,{recursive:true})
function keep(name:string,data:unknown){
  const text=JSON.stringify(data,(_,value)=>{
    if(typeof value!=='string')return value
    return value.replace(/(?:https?|intent):[^\s"']+/gi,'sample link')
     .replace(/[^\s"']*[@][^\s"']*/g,'sample person')
     .replace(/[a-z0-9_+-]{32,}/gi,'sample')
  })
  writeFileSync(out+'/'+name+'.json',text)
}
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    for(const a of document.getAnimations()) if(a instanceof CSSTransition) a.finish()
    for(const n of document.querySelectorAll('body *'))if(n.firstChild)void getComputedStyle(n).color
  })
}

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
        const frame=e.tagName==='CANVAS'?e.closest('[data-trip-map-surface]')?.querySelector('.trip-map-surface__frame'):null
        const style=getComputedStyle(frame??e)
        const line=style.outlineStyle!=='none'&&parseFloat(style.outlineWidth)>=1
        const label=e.getAttribute('aria-label')||e.id||e.textContent?.trim().slice(0,55)
        return {label,node:e.tagName,part:e.classList[0],hit,line,outline:style.outline,shadow:style.boxShadow,
          rect:[box.x,box.y,box.width,box.height].map(Math.round)}
      })
      if(typeof step==='string'){
        if(step==='again'||log.at(-1)==='browser')break
      } else if(!step.hit&&pictures<3&&test.info().project.name==='chromium'){
        await page.screenshot()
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
export async function readSharing(page:Page,name:string) {
  const from=page.viewportSize()
  const current=await page.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches)
  await page.emulateMedia({colorScheme:current?'dark':'light',reducedMotion:'reduce'})
  try{
    await measure(page,name)
  }finally{
    if(from)await page.setViewportSize(from)
    await page.emulateMedia({colorScheme:current?'dark':'light',reducedMotion:'reduce'})
    await settle(page)
  }
}
async function measure(page:Page,name:string) {
  await settle(page)
  keep(name+'-tree',await tree(page))
  const report: Record<string,unknown>={}
  report.initial=await page.evaluate(()=>[document.activeElement?.tagName,document.activeElement?.className,document.activeElement?.closest('dialog,[role=dialog]')!==null])
  if (test.info().project.name === 'chromium') {
    const dev = await page.context().newCDPSession(page)
    const {nodes}=await dev.send('Accessibility.getFullAXTree')
    keep(name+'-ax',nodes.filter(n=>!n.ignored && n.role?.value!=='InlineTextBox').map(n=>[n.role?.value,n.name?.value,n.description?.value,undefined,n.properties?.filter(p=>['live','atomic','focused','invalid','selected','expanded','checked','pressed','level','modal'].includes(p.name)).map(p=>[p.name,p.value.value])]))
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
      await page.screenshot()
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
    if(width===320 && scale===312 && ['next-time','all','search','busy','friend-keep'].includes(name)){
      const start=page.locator('.stop[data-mark="next"] .stop__start')
      if(await start.count()){
        const data:unknown[]=[]
        const size=async(phase:string)=>{
          const m=await start.first().evaluate(e=>{
            const par=e.closest('.stop')!, words=e.closest('.stop__words')!
            const r=e.getBoundingClientRect()
            const s=getComputedStyle(e)
            return {text:e.textContent,room:words.getBoundingClientRect().width,over:par.scrollWidth-par.clientWidth,
            font:s.fontSize,box:[r.left,r.top,r.width,r.right].map(x=>Math.round(x*10)/10),view:[innerWidth,innerHeight]}
          })
          data.push({phase,...m})
        }
        await size('initial')
        await page.waitForTimeout(300)
        await size('after 300')
        await page.waitForTimeout(1000)
        await size('after 1300')
        const saved=await page.evaluateHandle(()=>[document.documentElement,...document.querySelectorAll<HTMLElement>('body *')].filter(e=>e.scrollHeight>e.clientHeight||e.scrollWidth>e.clientWidth).map(e=>({e,top:e.scrollTop,left:e.scrollLeft})))
        await start.first().evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}))
        await settle(page)
        await size('in the list')
        if(!name.startsWith('friend-'))await page.screenshot({path:out+'/'+name+'-read.png'})
        await size('painted')
        const reading=await shape(page)
        report['at-312']=reading
        await saved.evaluate(items=>{for (const v of items)v.e.scrollTo({top:v.top,left:v.left,behavior:'instant'})})
        await saved.dispose()
        await settle(page)
        await size('back')
        await page.evaluate(()=>document.documentElement.style.fontSize='200%')
        await settle(page)
        const basis=await shape(page)
        await size('again at 200')
        await page.evaluate(()=>document.documentElement.style.fontSize='312%')
        await settle(page)
        await size('again at 312')
        await page.waitForTimeout(900)
        await size('900 later')
        report['again-312']=await shape(page)
        report['again-200']=basis
        keep(name+'-events',data)
      }
    }
    if(width===320 && scale===312)report.widths=await page.evaluate(()=>[...document.querySelectorAll('.paper-window,.paper-window h2,.paper-window .paper-body,.map-days button,.map-tools-panel__search,.stop[data-mark="next"],.stop[data-mark="next"] .stop__words,.stop[data-mark="next"] .stop__start')].map(e=>{
      const style=getComputedStyle(e)
      const r=e.getBoundingClientRect()
      return [e.className,style.fontSize,style.fontFamily,r.width,r.height,e.clientWidth,e.scrollWidth,style.lineHeight,style.overflowY]
    }))
    if(width===320 && scale===312)await page.screenshot()
    if(width===320 && scale===200)await page.screenshot()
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
    await page.screenshot()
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
        else await page.screenshot()
        last.push(start,end)
      }
    }
    await original.evaluate(e=>e?.isConnected&&e.focus())
    report.tab=log
  } else if(name!=='calendar') {
    report.pageTabs=await pageOrder(page,name)
  }
  keep(name,report)
}
