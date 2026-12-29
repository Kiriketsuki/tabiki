import { setTimeout as wait } from 'node:timers/promises'
import type { sampleLinks } from './sample'

interface Driver {
  tap(link: string): Promise<void>
  steps(): Promise<string[]>
  picture(name: string): Promise<void>
  recents(): Promise<void>
}

/** The page reports only these fixed steps. Do not print command or browser errors. */
export async function walk(
  links: Awaited<ReturnType<typeof sampleLinks>>,
  driver: Driver,
) {
  const step = async (name: string, picture = false) => {
    const end = Date.now() + 160_000
    for (;;) {
      const steps = await driver.steps()
      if (steps.includes(name)) break
      if (
        steps.some((s) => s.startsWith('failed-') || s === 'bad-request') ||
        Date.now() > end
      ) {
        if (steps.includes('bad-request'))
          console.error('A request did not match a read of the test share.')
        else console.error('The page did not reach ' + name + '.')
        throw new Error()
      }
      await wait(200)
    }
    if (picture) await driver.picture('links-' + name)
    console.log('OK  ' + name)
  }
  await driver.tap('https://tabiki.app/s#' + links.live)
  await step('page')
  await step('route')
  await step('cover', true)
  await step('trip', true)
  await step('settings')
  await driver.recents()
  await driver.tap('https://tabiki.tetsuhiro.dev/s/?from=chat#' + links.live)
  await step('warm', true)
  await step('form')
  await driver.tap('https://tabiki.app/s#' + links.stopped)
  await step('draft', true)
  await step('waiting', true)
  await step('old')
  await step('stopped', true)
  await driver.recents()
  await driver.tap('https://tabiki.app/s#' + links.stopped)
  await step('again')
  await driver.tap('https://tabiki.app/s')
  await step('paste', true)
  await driver.recents()
}
