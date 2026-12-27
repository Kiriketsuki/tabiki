import { readFileSync } from 'node:fs'
import { Given, Then, When } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import type { TrKipWorld } from '../support/world'

Given(
  'Tabiki has saved the app on this device',
  async function (this: TrKipWorld) {
    await this.goto('/')
    await this.page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    )
  },
)

When(
  'I open the handwriting proof without a signal',
  async function (this: TrKipWorld) {
    await this.context.setOffline(true)
    // Use the same isolated proof before and after the screens adopt the type.
    await this.page.addStyleTag({
      content: readFileSync('src/styles/tabiki-hand.css', 'utf8'),
    })
    await this.page.evaluate(() => {
      const sample = document.createElement('div')
      sample.className = 'tabiki-hand'
      sample.id = 'hand-proof'
      sample.style.cssText =
        'position:fixed;top:0;left:0;width:232px;font-size:32px;line-height:40px'
      document.body.append(sample)
    })
  },
)

Then(
  'Tabiki Hand fits {string} on one title line',
  async function (this: TrKipWorld, title: string) {
    const result = await this.page
      .locator('#hand-proof')
      .evaluate(async (sample, text) => {
        sample.textContent = text
        const family = getComputedStyle(sample).fontFamily
        const faces = await document.fonts.load('32px "Tabiki Hand"', text)
        await document.fonts.ready
        return {
          family,
          loaded: faces.some((face) => face.status === 'loaded'),
          height: sample.clientHeight,
          width: sample.scrollWidth,
        }
      }, title)
    expect(result.family).toMatch(/^["']?Tabiki Hand/)
    expect(result.loaded).toBe(true)
    expect(result.height).toBe(40)
    expect(result.width).toBeLessThanOrEqual(232)
  },
)

Then(
  'Japanese, Thai and Arabic names share the handwritten baseline',
  async function (this: TrKipWorld) {
    const lines = await this.page
      .locator('#hand-proof')
      .evaluate(async (sample) => {
        sample.style.fontSize = '17px'
        sample.style.lineHeight = '24px'
        sample.replaceChildren()
        for (const [lang, name] of [
          ['ja', '東京駅'],
          ['th', 'ลิสบอน'],
          ['ar', 'لشبونة'],
        ]) {
          const row = document.createElement('div')
          for (const [language, text] of [
            ['en', 'Porto'],
            [lang, name],
          ]) {
            const part = document.createElement('bdi')
            part.lang = language
            const baseline = document.createElement('i')
            baseline.style.cssText =
              'display:inline-block;width:0;height:0;vertical-align:baseline'
            part.append(text, baseline)
            row.append(part, ' ')
          }
          sample.append(row)
        }
        await document.fonts.ready
        return Array.from(sample.children, (row) => {
          const [left, right] = row.querySelectorAll('i')
          return [
            row.clientHeight,
            left.getBoundingClientRect().top -
              right.getBoundingClientRect().top,
          ]
        })
      })
    expect(lines).toEqual([
      [24, 0],
      [24, 0],
      [24, 0],
    ])
  },
)
