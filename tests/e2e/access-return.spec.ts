import { test, expect, type Locator } from '@playwright/test'
import { phone } from '@test/helpers/filled-trip'
import { stubNetwork } from '@test/helpers/real-database'
test.describe.configure({retries:0,timeout:60000})
test.use({...phone,reducedMotion:'reduce'})
for(const history of [false,true]) for(const width of [414,320]) for (const fixed of [false,true]) {
test('return '+[history,width,fixed].join(' '),async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true}).first()
  const check=async(_name:string,loc:Locator)=>expect(loc).toBeVisible()
  const frame=()=>page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  await stubNetwork(page)
  await page.goto('/')
  const settings = page.getByRole('link', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await page.evaluate(() => {
    const answer = new Promise((resolve) => {
      window.addEventListener(
        'backup-ready',
        () => resolve({ wasRestored: false, copy: 'at-apple' }),
        { once: true },
      )
    })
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
        nativePromise: () => answer,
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

  const size = {width,height:width===320?568:896}
  const change=async()=>{
    await page.setViewportSize(size)
    await page.evaluate(()=>{
      document.documentElement.style.fontSize='312%'
      document.querySelector<HTMLElement>('main')!.style.setProperty('overflow-anchor','none')
    })
  }
  const licences = page.getByRole('link',{name:'Open source licences'})
  const back = button('Back to Settings')
  if(history){
    await settings.press('Enter')
    await licences.press('Enter')
  await expect(back).toBeFocused()
  const search = page.getByRole('searchbox', { name: 'Find a part or licence' })
  await expect(search).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  const part = page.locator('summary').filter({ hasText: phonePart })
  await part.press('Enter')
  await check(
    'open source licences',
    page.getByText('Terms of the sample licence'),
  )

    await change()
  await expect(part).toBeFocused()
  await expect(part).toBeInViewport({ ratio: 0.5 })
  await search.focus()
  await page.keyboard.press('Tab')
  await expect(part).toBeFocused()
  await expect(part).toBeInViewport({ ratio: 0.5 })
  await back.press('Enter')
  await expect(licences).toBeFocused()
  await expect(licences).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(back).toBeFocused()
  await page.goBack()
  await expect(licences).toBeFocused()


  }else{
    await change()
    await settings.tap()
  }
  await licences.tap()
  await expect(back).toBeFocused()
  await page.getByRole('searchbox').waitFor()
  await frame()
  await back.tap()
  await expect(licences).toBeFocused()
  if(!fixed)await licences.evaluate(e=>e.removeAttribute('data-follow-focus'))
  const read=async(stage:string)=>{
    const m=await licences.evaluate(a=>{
      const rect=a.getBoundingClientRect(),main=a.closest('main')!,sheet=a.closest('.settings')!
      const contact=a.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2))
      const visible=a.matches(':focus-visible')
      const controls=a.hasAttribute('data-follow-focus')
      const words=document.body.innerText.includes('If the backup of your iPhone')
      const font=getComputedStyle(document.documentElement).fontSize
      return [+(document.activeElement===a),+visible,+controls,+words,+contact,Math.round(rect.y),Math.round(rect.height),main.clientHeight,main.scrollHeight,Math.round(main.scrollTop),Math.round(sheet.getBoundingClientRect().height),font]
    })
    console.log('NOTE '+JSON.stringify([history,width,fixed,stage,...m]))
  }
  await read('return')
  await page.evaluate(()=>document.fonts.ready.then(()=>true))
  await frame()
  await frame()
  await read('ready')
  await page.evaluate(()=>window.dispatchEvent(new Event('backup-ready')))
  await expect(page.getByText(/If the backup of your iPhone/)).toBeVisible()
  await frame()
  await read('note')
  await page.waitForTimeout(300)
  await read('done')
})
}
