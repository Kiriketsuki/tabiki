/** Pictures of the letters below a map, before and after the credit gets more room. */
import { expect, test, type Page } from '@playwright/test'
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

test.describe.configure({retries:0,timeout:100_000})
test('each link below the map has room for focus in an open day',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await open(page,'/trips/portugal-sample')
  const credit=page.locator('.map-credits').first()
  const links=credit.getByRole('link')
  await expect(links).toHaveCount(3)
  await expect(page.locator('.map-scale__bar')).toBeVisible()
  const faults:string[]=[]
  for(const width of [320,390,565]){
    await page.setViewportSize({width,height:width===320?568:width===390?844:800})
    for(const size of [200,312]){
      await page.evaluate(async zoom=>{
        document.documentElement.style.fontSize=zoom+'%'
        await document.fonts.ready
      },size)
      await page.waitForTimeout(400)
      await page.keyboard.press('Tab')
      for(let i=0;i<3;i++){
        const link=links.nth(i)
        if(i===0)await link.focus()
        else await page.keyboard.press('Tab')
        await page.waitForTimeout(120)
        const area=await link.evaluate(el=>{
          const visible=(n:Element)=>{const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round)}
          const box=el.getBoundingClientRect()
          const middle=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)
          return {active:document.activeElement===el,hit:el.contains(middle),link:visible(el),other:middle?.className,header:[...document.querySelectorAll('.open-day__line,.open-day__head,#sheet-panel')].map(visible)}
        })
        const tag='map-link-'+width+'-'+size+'-'+i
        console.log(tag,JSON.stringify(area))
        if(!area.active||!area.hit)faults.push(tag)
        if(test.info().project.name==='chromium'||!area.active||!area.hit)await page.screenshot({path:'pictures/access/'+tag+'.png'})
      }
    }
  }
  expect(faults).toEqual([])
})
