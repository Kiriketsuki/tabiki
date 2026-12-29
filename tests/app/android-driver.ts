import type { AndroidDevice } from '@playwright/test'

/**
 * A tap outside the web view starts the Playwright driver on the virtual phone.
 * In Playwright 1.66.1 close marks the device as closed before it looks for the
 * driver. That leaves the test waiting for the driver until the time runs out.
 */
export async function closeWithDriver(
  phone: Pick<AndroidDevice, 'shell' | 'close'>,
) {
  try {
    await phone.shell('am force-stop com.microsoft.playwright.androiddriver')
  } finally {
    await phone.close()
  }
}
