import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import { device, sampleDevice, wrongDate } from '@test/helpers/backup-device'
import { readFile } from 'node:fs/promises'
import type { TrKipWorld } from '../support/world'

interface BackupWorld extends TrKipWorld {
  source: Awaited<ReturnType<typeof device>>
  target: Awaited<ReturnType<typeof device>>
}

Given(
  'I have the Portugal sample with a booking attachment and a budget',
  async function (this: BackupWorld) {
    this.source = await sampleDevice()
  },
)

When(
  'I back up everything and restore the zip on an empty device',
  async function (this: BackupWorld) {
    const archive = await this.source.backup.create()
    await this.page.setViewportSize({ width: 390, height: 844 })
    await this.goto('/settings')
    const picker = this.page.waitForEvent('filechooser')
    await this.page.getByRole('button', { name: 'Restore' }).click()
    await (
      await picker
    ).setFiles({
      name: 'sample.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(archive),
    })
    await expect(this.page.getByRole('status')).toContainText(
      'restored 2 trips',
    )
    const download = this.page.waitForEvent('download')
    await this.page.getByRole('button', { name: 'Back up everything' }).click()
    const file = await download
    this.target = await device()
    await this.target.backup.restore(
      await readFile(await file.path()),
      () => false,
    )
  },
)

Then(
  'both devices have the same trip records and attachment files',
  async function (this: BackupWorld) {
    expect(await this.target.snapshot()).toEqual(await this.source.snapshot())
  },
)

When(
  'I choose a backup with a wrong trip date',
  async function (this: BackupWorld) {
    this.target = await device()
    const archive = await this.source.backup.create()
    await this.target.backup.restore(archive, () => false)
    await expect(
      this.target.backup.restore(await wrongDate(archive), () => true),
    ).rejects.toThrow(
      'A trip in this backup has a wrong date. Nothing changed on this device.',
    )
  },
)

Then(
  'Tabiki tells me about the wrong date and keeps my trips',
  async function (this: BackupWorld) {
    expect(await this.target.snapshot()).toEqual(await this.source.snapshot())
  },
)
