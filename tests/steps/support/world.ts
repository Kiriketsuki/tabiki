import { World, setWorldConstructor } from '@cucumber/cucumber'
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright'

export class TrKipWorld extends World {
  browser!: Browser
  context!: BrowserContext
  page!: Page

  async launchBrowser(): Promise<void> {
    this.browser = await chromium.launch()
    this.context = await this.browser.newContext()
    this.page = await this.context.newPage()
  }

  async closeBrowser(): Promise<void> {
    await this.context?.close()
    await this.browser?.close()
  }
}

setWorldConstructor(TrKipWorld)
