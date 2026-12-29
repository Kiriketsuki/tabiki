import { mkdirSync, writeFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { phone } from '@test/helpers/filled-trip'
import { stubNetwork } from '@test/helpers/real-database'

test.use({...phone, viewport:{width:414,height:896},reducedMotion:'reduce'})
test.describe.configure({retries:0,timeout:100_000})
mkdirSync('pictures/return',{recursive:true})
for(const way of ['tap','click','key'] as const){
test('the position of the link after '+way, async({page})=>{
  await stubNetwork(page)
  await page.goto('/')
  const settings = page.getByRole('link', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await page.evaluate(() => {
    Object.assign(window, {
      androidBridge: {},
      Capacitor: {
        isNativePlatform: () => true,
        PluginHeaders: [
          {
            name: 'PhoneBackup',
            methods: [{ name: 'state', rtype: 'promise' }],
          },
        ],
        nativePromise: () =>
          Promise.resolve({ wasRestored: false, copy: 'possible' }),
      },
    })
  })
  const phonePart = 'androidx.versionedparcelable:versionedparcelable'
  await page.route('**/*-licences.json', (route) => {
    const name = route.request().url().endsWith('/native-licences.json')
      ? phonePart
      : 'Web part'
    return route.fulfill({
      json: {
        parts: [{ name, version: '1.2.3', licence: 'MIT', text: 0 }],
        texts: ['Terms of the sample licence'],
      },
    })
  })

  await page.evaluate(()=>{
    document.documentElement.style.fontSize='312%'
    const main=document.querySelector('main')!
    main.style.setProperty('overflow-anchor','none')
  })
  const frame=()=>page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  const click=async(button:typeof settings)=>{
    if(way==='key')await button.press('Enter')
    else if(way==='tap')await button.tap()
    else await button.click()
  }
  await click(settings)
  const link=page.getByRole('link',{name:'Open source licences'})
  const back=page.getByRole('button',{name:'Back to Settings'})
  const select=async(repair:boolean,log:unknown[])=>{
    await click(link)
    await expect(back).toBeFocused()
    await page.getByRole('searchbox',{name:'Find a part or licence'}).waitFor()
    await frame()
    await click(back)
    await expect(link).toBeFocused()
    await link.evaluate((e,keep)=>{if(!keep)e.removeAttribute('data-follow-focus')},repair)
    const metrics=async(phase:string)=>{
      const m=await link.evaluate((e,phase)=>{
        const box=e.getBoundingClientRect()
        const main=e.closest('main')!
        const title=document.querySelector('#backup-title')!
        const sheet=document.querySelector('.settings')!
        return {phase,active:e===document.activeElement,keyboard:e.matches(':focus-visible'),follow:e.hasAttribute('data-follow-focus'),top:Math.round(box.top),h:Math.round(box.height),
        view:[main.clientHeight,main.scrollHeight,Math.round(main.scrollTop)],sheet:Math.round(sheet.getBoundingClientRect().height),title:Math.round(title.getBoundingClientRect().height),
        hit:e.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)),
        phoneText:document.body.innerText.includes('If the backup of your phone')}
      },phase)
      log.push({repair,...m})
    }
    await metrics('return')
    await frame()
    await page.evaluate(()=>document.fonts.ready.then(()=>undefined))
    await frame()
    await metrics('ready')
    await page.locator('#backup-title').evaluate(h=>{h.style.paddingBlockEnd='120vh'})
    await metrics('note')
    await frame()
    await metrics('paint')
    await page.waitForTimeout(500)
    await metrics('after')
    await page.screenshot({path:'pictures/return/'+way+'-'+repair+'.png'})
  }
  const rows:unknown[]=[]
  for(const yes of [false,true]){
    await select(yes,rows)
    writeFileSync('pictures/return/'+way+'.json',JSON.stringify(rows))
  }
})
}
