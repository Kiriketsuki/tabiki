/** Take a picture only after the browser has loaded Portugal Sample and the links on its map. */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { sampleDevice } from '../helpers/backup-device'
import { APP, PHONE, launch, simctl, startPhone, untilAppRuns } from './iphone-phone'

const out = 'app-check/access'
const copy = 'build/Pictures.app'
mkdirSync(out, {recursive:true})
const [built] = process.argv.slice(2)
cpSync(built, copy, {recursive:true})
const page = join(copy,'public','index.html')
const text = readFileSync(page,'utf8')
const boot = /<script\s+src="\/boot\.js">/
if(!boot.test(text)) throw new Error('Look for boot.js.')
writeFileSync(page,text.replace(boot,'<script src="/observe.js"></script>$&'))
writeFileSync(join(copy,'public','observe.js'),`
  const waitForLinks=setInterval(async()=>{
    const page = document.querySelector('.paper-page')
    const row = document.querySelector('.field-journal__row')
    const links = [...document.querySelectorAll('.map-credits a')]
    if(!page || !row || !links.some(el=>el.textContent.includes('OpenFreeMap')))return
    clearInterval(waitForLinks)
    await document.fonts.ready
    const line = el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return [el.textContent, new Set([...range.getClientRects()].map(r=>r.top)).size]
    }
    console.log('TRIP SIZE ' + JSON.stringify({body:parseFloat(getComputedStyle(page).fontSize),links:links.map(line)}))
  },500)
`)
await startPhone()
simctl('ui',PHONE,'appearance','light')
simctl('ui',PHONE,'content_size','large')
simctl('install',PHONE,copy)
const home=simctl('get_app_container',PHONE,APP,'data').trim()
const folder=join(home,'Library/Application Support/database')
mkdirSync(folder,{recursive:true})
const {sql}=await sampleDevice()
sql.exec("DELETE FROM trips WHERE id='second'")
sql.prepare('VACUUM INTO ?').run(join(folder,'tabiki.db'))
sql.close()
async function record(name:string){
  const app=launch()
  let log=''
  app.stdout.on('data',(part:Buffer)=>log+=part.toString())
  app.stderr.on('data',(part:Buffer)=>log+=part.toString())
  const words = /TRIP SIZE (\{.*\})/
  try {
    await untilAppRuns()
    const end=Date.now()+300_000
    while(!words.test(log)&&Date.now()<end)await wait(500)
    await wait(5500)
    simctl('io',PHONE,'screenshot',join(out,name+'.png'))
    const mark=words.exec(log)?.[1]
    if(!mark)throw Error('The trip or map did not load.')
    writeFileSync(join(out,name+'.json'),mark)
    console.log(name,mark)
  } finally {
    app.kill()
    await wait(2000)
  }
}
await record('normal')
simctl('ui',PHONE,'content_size','accessibility-extra-extra-extra-large')
writeFileSync(join(out,'size.txt'),simctl('ui',PHONE,'content_size'))
await record('largest')
simctl('ui',PHONE,'appearance','dark')
await record('night')
simctl('ui',PHONE,'appearance','light')
simctl('ui',PHONE,'content_size','large')
