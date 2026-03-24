import { Before, After, Status } from '@cucumber/cucumber'
import type { TrKipWorld } from './world'

Before(async function (this: TrKipWorld) {
  await this.launchBrowser()
})

After(async function (this: TrKipWorld, scenario) {
  if (scenario.result?.status === Status.FAILED) {
    const screenshot = await this.page.screenshot()
    this.attach(screenshot, 'image/png')
  }
  await this.closeBrowser()
})
