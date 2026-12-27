import { World, setWorldConstructor } from '@cucumber/cucumber'
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright'
import type { FullTrip } from '@/domains/trip/models/persisted'
import {
  installSeededDb,
  stayOnFirstPage,
  readSeededTables,
  type SeedData,
  type SeedTables,
} from '@test/helpers/seeded-db'

const BASE_URL = process.env.BDD_BASE_URL ?? 'http://127.0.0.1:4173'

export class TrKipWorld extends World {
  browser!: Browser
  context!: BrowserContext
  page!: Page
  exportedFiles?: Map<string, string>
  importedTrip?: FullTrip | null
  currentBookingName?: string
  attachmentPaths: Record<string, string> = {}
  tripSlug?: string
  tripName?: string

  async launchBrowser(): Promise<void> {
    this.browser = await chromium.launch()
    this.context = await this.browser.newContext()
    this.page = await this.context.newPage()
    await stayOnFirstPage(this.page)
  }

  async closeBrowser(): Promise<void> {
    await this.context?.close()
    await this.browser?.close()
  }

  async seedTables(seed: Partial<SeedData>): Promise<void> {
    await installSeededDb(this.page, seed)
  }

  async readTables(): Promise<SeedTables> {
    return readSeededTables(this.page)
  }

  async goto(path = '/'): Promise<void> {
    await this.page.goto(`${BASE_URL}${path}`)
  }
}

setWorldConstructor(TrKipWorld)
