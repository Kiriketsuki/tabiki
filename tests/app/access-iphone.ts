/** A new phone with the largest letters. Use an empty app. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PHONE, simctl, startPhone } from './iphone-phone'
const out = 'app-check/access'
mkdirSync(out, { recursive: true })
await startPhone()
simctl('ui', PHONE, 'appearance', 'light')
simctl('ui', PHONE, 'content_size', 'accessibility-extra-extra-extra-large')
writeFileSync(join(out, 'size.txt'), simctl('ui', PHONE, 'content_size'))
const list = JSON.parse(simctl('list', 'devices', '-j')) as {
  devices: Record<string, { name: string; udid: string }[]>
}
const id = Object.values(list.devices)
  .flat()
  .find((d) => d.name === PHONE)?.udid
if (!id) throw new Error('The new simulator has no id.')
writeFileSync('build/device', id)
