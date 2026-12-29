import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pickerFiles } from './files'

/** Build beside the test, so Tabiki never has to share its own Documents folder. */
export function installSamples(temp: string, id: string) {
  if (id !== 'app.tabiki.test' && id !== 'app.tabiki')
    throw new Error('Choose a Tabiki app for the simulator.')
  const project = join(temp, 'private-test')
  cpSync('tests/app/picker/iphone', project, { recursive: true })
  writeFileSync(join(project, 'Tabiki.swift'), 'let tabikiID = "' + id + '"\n')
  const folder = join(project, 'Examples')
  mkdirSync(folder)
  for (const [name, data] of Object.entries(pickerFiles()))
    writeFileSync(join(folder, name), data)
  return project
}
