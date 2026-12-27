/**
 * Use this in place of `isMobile: true`. Firefox in Playwright has no such option
 * and refuses the whole test, so there the size and the touch screen must do.
 */
export async function isMobile(
  { browserName }: { browserName: string },
  use: (value: boolean) => Promise<void>,
): Promise<void> {
  await use(browserName !== 'firefox')
}
