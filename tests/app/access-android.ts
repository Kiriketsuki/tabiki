/** Read the test app on a fresh virtual phone. Only the Portugal fixture goes in. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { adb, connect, expect, ignoreClosedConnections, openApp, stopApp } from './android-phone'
import { zipSample } from '../helpers/real-database'

const out = 'app-check/access'
mkdirSync(out,{recursive:true})
ignoreClosedConnections()
const phone=await connect()
const normal=adb('settings','get','system','font_scale').trim()
let page=await openApp(phone)
async function record(name:string) {
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
  })
  const facts=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('h1,h2,main,nav a,nav button,.paper-window,.paper-body,button[data-day-toggle],.stop,.paper-field input')].filter(e=>e.offsetWidth>0).map(e=>({
    label:e.ariaLabel||e.innerText.slice(0,65),font:getComputedStyle(e).fontSize,box:e.getBoundingClientRect().toJSON(),scroll:e.scrollWidth,width:e.clientWidth
  })))
  const state=await page.evaluate(()=>{
    const buttons=[...document.querySelectorAll<HTMLElement>('.paper-bar > a,.paper-bar > button,.paper-bar .radial-fab > button')]
    const covered=buttons.filter(e=>{
      const b=e.getBoundingClientRect()
      return !e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))||b.bottom>innerHeight+1||b.right>innerWidth+1||b.left<0
    }).map(e=>e.innerText)
    return {width:innerWidth,height:innerHeight,count:buttons.length,covered,dialog:!!document.querySelector('dialog[open],[role=dialog]')}
  })
  writeFileSync(out+'/'+name+'.json',JSON.stringify({scale:adb('settings','get','system','font_scale').trim(),facts,state},null,2))
  const file='/sdcard/tabiki-'+name+'.xml'
  let tree=''
  for(let attempt=0;attempt<4;attempt++) {
    try{
      adb('uiautomator','dump',file)
      tree=adb('cat',file)
      if(tree.includes('android.webkit.WebView') && (tree.match(/<node /g)?.length??0)>15) break
      await page.waitForTimeout(1000)
    }catch{
      await page.waitForTimeout(1000)
    }
  }
  writeFileSync(out+'/'+name+'.xml',tree)
  console.log(name,'tree length',tree.length,'visible elements',facts.length)
  await phone.screenshot({path:out+'/'+name+'.png'})
}
const hit=(name:string|RegExp)=>page.getByRole('button',{name,exact:typeof name==='string'}).first().click()
async function go(path:string) {
  await page.goto(new URL(path,page.url()).href)
}
const trip='/trips/portugal-sample'
try {
  await hit('Add. New trip or import')
  await hit('Import a trip')
  await page.waitForURL(/\/import/)
  await page.locator('input[type=file]').setInputFiles({name:'portugal-sample.zip',mimeType:'application/zip',buffer:zipSample((_name,text)=>text)})
  await hit('Import')
  await page.waitForURL(/\/trips\/portugal-sample/)
  await expect(page.getByRole('button',{name:'Open all days'})).toBeVisible()
  await record('normal')
  stopApp()
  adb('settings','put','system','font_scale','2.0')
  page=await openApp(phone)
  await expect(page.locator('.field-journal__row').first()).toBeVisible()
  await record('trips')
  await go(trip)
  await expect(page.getByRole('button',{name:'Open all days'})).toBeVisible()
  await record('plan')
  await hit(/^Day 1\b/)
  await expect(page.locator('.open-day__stops button').first()).toBeVisible()
  await record('day')
  await page.locator('.open-day__stops button').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await record('stop')
  await hit('Edit')
  await expect(page.locator('#stop-name')).toBeVisible()
  await record('edit')
  await go(trip+'?sheet=bookings')
  await expect(page.locator('.bookings-tab__row').first()).toBeVisible()
  await record('bookings')
  await go(trip+'/bookings/sample-flight-out')
  await expect(page.getByRole('button',{name:'Edit',exact:true})).toBeVisible()
  await record('booking')
  await go(trip+'?sheet=budget')
  await expect(page.getByRole('button',{name:'Set up budget'})).toBeVisible()
  await record('budget')
  await go('/import')
  await expect(page.locator('input[type=file]')).toHaveCount(1)
  await record('import')
  await go('/settings')
  await expect(page.getByRole('button',{name:'Restore'})).toBeVisible()
  await record('settings')
  await hit('Choose a day')
  await expect(page.getByRole('dialog')).toBeVisible()
  await record('test')
  await hit('Start the test')
  await expect(page.locator('.today__day')).toBeVisible()
  await record('today')
  // Match the browser width on this fresh test phone as well.
  stopApp()
  const density=Number(adb('wm','density').match(/\d+/g)?.at(-1))
  if(!density)throw new Error('The virtual phone has no density.')
  const width=Math.round(320*density/160)
  const height=Math.round(568*density/160)
  try{
    adb('wm','size',width+'x'+height)
    page=await openApp(phone)
    await go(trip)
    await expect(page.getByRole('tab',{name:'Plan'})).toBeVisible()
    await record('narrow')
    await hit('Find a place')
    const tools=page.getByRole('region',{name:'Find a place'})
    await tools.getByText('Stops and ways',{exact:true}).press('Enter')
    await expect(tools.getByRole('list',{name:'Stops and ways'})).toBeVisible()
    await record('ways')
    await tools.getByText('Stops and ways',{exact:true}).press('Enter')
    await page.keyboard.press('Escape')
    await expect(tools).toHaveCount(0)
    await page.evaluate(()=>localStorage.setItem('tabiki:unsaved-words','1'))
    await go('/settings')
    await expect(page.getByText(/Tabiki closed while you wrote/)).toBeVisible()
    await record('lost')
    await hit('OK')
    const choice=page.getByRole('switch',{name:'Plain letters for names'})
    await choice.click()
    await expect(choice).toBeChecked()
    await record('letters')
    await go(trip)
    await expect(page.getByRole('tab',{name:'Plan'})).toBeVisible()
    await record('plain')
    adb('wm','user-rotation','lock','1')
    await page.waitForTimeout(1800)
    await record('side')
  }finally{
    adb('wm','user-rotation','free')
    adb('wm','size','reset')
  }
} finally {
  adb('settings','put','system','font_scale',normal || '1.0')
  await phone.close()
}
