/** Use a new simulator and a database that contains the Portugal fixture only. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { sampleDevice } from '../helpers/backup-device'
import { APP, PHONE, simctl, startPhone } from './iphone-phone'

const out='app-check/access'
mkdirSync(out,{recursive:true})
await startPhone()
simctl('ui',PHONE,'appearance','light')
simctl('ui',PHONE,'content_size','large')
const [built]=process.argv.slice(2)
simctl('install',PHONE,built)
async function record(name:string) {
  simctl('launch',PHONE,APP)
  await wait(name==='empty'?75_000:42_000)
  simctl('io',PHONE,'screenshot',join(out,name+'.png'))
  simctl('terminate',PHONE,APP)
}
await record('empty')
const home=simctl('get_app_container',PHONE,APP,'data').trim()
const db=join(home,'Library/Application Support/database/tabiki.db')
const {sql}=await sampleDevice()
sql.exec("DELETE FROM trips WHERE id='second'")
sql.prepare('VACUUM INTO ?').run(db+'.sample')
sql.close()
execFileSync('cp',[db+'.sample',db])
await record('normal')
simctl('ui',PHONE,'content_size','accessibility-extra-extra-extra-large')
writeFileSync(join(out,'size.txt'),simctl('ui',PHONE,'content_size'))
await record('largest')
simctl('ui',PHONE,'appearance','dark')
await record('night')
simctl('ui',PHONE,'appearance','light')
simctl('ui',PHONE,'content_size','large')
const list=JSON.parse(simctl('list','devices','-j')) as {devices:Record<string,{name:string;udid:string}[]>}
const id=Object.values(list.devices).flat().find(d=>d.name===PHONE)?.udid
if(!id) throw new Error('The new simulator has no id.')
writeFileSync('build/device',id)
