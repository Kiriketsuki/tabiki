/** Pictures of the letters below a map, before and after the credit gets more room. */
import { expect, test, type Page } from '@playwright/test'
import { faultsInBothThemes } from '@test/helpers/accessibility'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { serveTiles } from '@test/helpers/map-tiles'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

async function open(page: Page, path: string): Promise<void> {
  await serveTiles(page)
  // A map without a source of streets has nobody to credit.
  await page.route('https://tiles.openfreemap.org/styles/**', (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        version: 8,
        sources: {
          openmaptiles: {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet',
          },
        },
        layers: [],
      },
    }),
  )
  await installSeededDb(page, seedOf(sampleTrip()))
  // On a day of the trip, the start page is Today and not the list.
  await page.clock.install({
    time: instantAt(
      path === '/' ? '2027-04-01' : '2027-05-14',
      '13:05',
      LISBON,
    ),
  })
  await page.goto(path)
}

test.describe.configure({retries:0,timeout:180_000})
for(const [name, path] of [['trips','/'],['plan','/trips/portugal-sample'],['today','/trips/portugal-sample/today']]) {
  test('the map credits on '+name,async({page})=>{
    await open(page,path)
    const credit=page.locator('.map-credits').first()
    await expect(credit.getByRole('link')).toHaveCount(3)
    const settle=()=>page.evaluate(async()=>{
      await document.fonts.ready
      await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
      for(const fade of document.getAnimations())if(fade instanceof CSSTransition)fade.finish()
    })
    for(const colorScheme of ['light','dark'] as const){
      await page.emulateMedia({colorScheme,reducedMotion:'reduce'})
      await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme)
      for(const width of [320,390,414,565]) {
        await page.setViewportSize({width,height:width===320?568:width===390?844:width===414?896:800})
        for(const size of [100,200,312]) {
          await page.evaluate(zoom=>document.documentElement.style.fontSize=zoom+'%',size)
          await settle()
          await credit.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
          await settle()
          console.log(name,width,size,colorScheme,await credit.evaluate(el=>{
            const s=getComputedStyle(el)
            const clip=(n:Element)=>{const r=n.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round)}
            return {font:s.fontSize,line:s.lineHeight,credit:clip(el),links:[...el.querySelectorAll('a')].map(clip),panel:document.querySelector('#sheet-panel')?.clientHeight}
          }))
          if(test.info().project.name==='chromium')await page.screenshot({path:'pictures/credits/'+[name,size,width,colorScheme].join('-')+'.png'})
        }
      }
    }
  })
}

test('the two scans keep a bad colour and a nameless button on each paper',async({page})=>{
  await page.goto('/privacy.html')
  await page.evaluate(()=>{
    const button=document.createElement('button')
    button.style.cssText='width:50px;height:50px'
    const note=document.createElement('p')
    note.style.cssText='font:normal 16px sans-serif;color:#555;background-color:#575757'
    note.textContent='Poor contrast on purpose.'
    document.body.replaceChildren(button,note)
  })
  const bad=await faultsInBothThemes(page,'test')
  for(const paper of ['light','dark']){
    expect(bad.some(f=>f.startsWith('test, '+paper+': color-contrast ')),bad.join('\n')).toBe(true)
    expect(bad.some(f=>f.startsWith('test, '+paper+': button-name ')),bad.join('\n')).toBe(true)
  }
})

test('the old margin split the first name at the largest text size',async({page})=>{
  await page.setViewportSize({width:414,height:896})
  await open(page,'/')
  const name=page.locator('.map-credits').getByRole('link',{name:'OpenFreeMap'})
  await expect(page.locator('.map-scale__bar')).toBeVisible()
  await expect(name).toBeVisible()
  const lines=()=>name.evaluate(el=>el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))
  await page.evaluate(async()=>{
    document.documentElement.style.fontSize='312%'
    document.documentElement.style.setProperty('--paper-credit','calc(3.75 * var(--paper-hit))')
    await document.fonts.ready
  })
  await expect.poll(lines).toBeGreaterThan(1.5)
  await page.evaluate(()=>document.documentElement.style.removeProperty('--paper-credit'))
  await expect.poll(lines).toBeCloseTo(1,1)
})
