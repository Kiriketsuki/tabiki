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
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined))
  const facts=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('h1,h2,main,nav a,nav button,.paper-window,.paper-body,button[data-day-toggle],.stop,.paper-field input')].filter(e=>e.offsetWidth>0).map(e=>({
    label:e.ariaLabel||e.innerText.slice(0,65),font:getComputedStyle(e).fontSize,box:e.getBoundingClientRect().toJSON(),scroll:e.scrollWidth,width:e.clientWidth
  })))
  writeFileSync(out+'/'+name+'.json',JSON.stringify({scale:adb('settings','get','system','font_scale').trim(),facts},null,2))
  const file='/sdcard/tabiki-'+name+'.xml'
  let tree=''
  for(let attempt=0;attempt<4;attempt++) {
    try{
      adb('uiautomator','dump',file)
      tree=adb('cat',file)
      if(tree.includes('android.webkit.WebView'))break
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
} finally {
  adb('settings','put','system','font_scale',normal || '1.0')
  await phone.close()
}
