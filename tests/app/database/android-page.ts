import type { Page } from '@playwright/test'

/**
 * The shell has one SQLite connection. As on iPhone, run the probe in a
 * document of its own so the app cannot begin a transaction during a save.
 */
export async function startDatabasePage(
  page: Page,
  script: string,
  onLine: (line: string) => void,
) {
  // This local page has no app script. Navigation ends the old timers and
  // releases the page's locks. The first database open rolls back a half save.
  await page.goto(new URL('/privacy.html', page.url()).href)
  await page.evaluate(async () => {
    if (
      new URL(document.URL).pathname !== '/privacy.html' ||
      document.querySelector('#app')
    )
      throw new Error('The database test needs a separate page.')
    // PageKeeper must bring back the normal app if Android ends the renderer.
    history.replaceState(null, '', '/')
    const { Capacitor } = window as unknown as {
      Capacitor: {
        nativePromise(
          plugin: string,
          call: string,
        ): Promise<{ wasRestored: boolean }>
      }
    }
    // As in PhoneSqliteAdapter, Android can lose the first answer to a new page.
    void Capacitor.nativePromise('PhoneBackup', 'state').catch(() => undefined)
    const reply = await Capacitor.nativePromise('PhoneBackup', 'state')
    if (typeof reply.wasRestored !== 'boolean')
      throw new Error('The phone did not answer.')
  })
  page.on('console', (message) => onLine(message.text()))
  // The probe starts its own loop. Only a kill ends that loop.
  await page.evaluate(script)
}
