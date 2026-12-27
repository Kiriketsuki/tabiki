import type { Page } from '@playwright/test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

export async function record(
  page: Page,
  file: string,
  journey?: () => Promise<void>,
) {
  const session = await page.context().newCDPSession(page)
  const folder = mkdtempSync(join(tmpdir(), 'trkip-motion-'))
  const frames: { name: string; time: number }[] = []
  session.on('Page.screencastFrame', (frame) => {
    const name = String(frames.length) + '.jpg'
    writeFileSync(join(folder, name), Buffer.from(frame.data, 'base64'))
    frames.push({ name, time: frame.metadata.timestamp! })
    void session.send('Page.screencastFrameAck', { sessionId: frame.sessionId })
  })
  try {
    await session.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 78,
      maxWidth: 960,
      maxHeight: 800,
    })
    if (journey) await journey()
    else {
      const menu = page.locator('.radial-fab__button')
      await menu.click()
      await page.waitForTimeout(500)
      await page.getByRole('button', { name: 'Start a new trip' }).click()
      await page.getByRole('dialog').waitFor()
      await page.getByLabel('Name', { exact: true }).fill('Kyoto rail weekend')
      await page.waitForTimeout(350)
      await page.keyboard.press('Escape')
      await page.getByRole('link', { name: 'Settings' }).click()
      await page.waitForTimeout(450)
      await page.getByRole('link', { name: 'Trips' }).click()
      await page.waitForTimeout(500)
    }
    await session.send('Page.stopScreencast')
    const manifest = frames
      .map(
        (f, i) =>
          "file '" +
          f.name +
          "'\nduration " +
          Math.max(0.01, (frames[i + 1]?.time ?? f.time + 0.5) - f.time),
      )
      .join('\n')
    writeFileSync(join(folder, 'frames.txt'), manifest)
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      join(folder, 'frames.txt'),
      '-vf',
      'pad=ceil(iw/2)*2:ceil(ih/2)*2',
      '-pix_fmt',
      'yuv420p',
      '-threads',
      '2',
      file,
    ])
  } finally {
    await session.detach()
    rmSync(folder, { recursive: true, force: true })
  }
}
