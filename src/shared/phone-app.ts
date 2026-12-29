/** The app has no address that another phone can open. #30 changes this one. */
const WEB_ADDRESS = 'https://tabiki.tetsuhiro.dev'

interface Shell {
  isNativePlatform?(): boolean
  getPlatform?(): string
}

function shell() {
  return (globalThis as { Capacitor?: Shell }).Capacitor
}

/**
 * True inside the app for Android or iPhone. The shell puts this object into the
 * page before the first script, so the web app needs no code of Capacitor.
 */
export function isPhoneApp(): boolean {
  return shell()?.isNativePlatform?.() === true
}

/** Only the app supplies the platform of its native file dialog. */
export function phonePlatform(): string | undefined {
  return isPhoneApp() ? shell()?.getPlatform?.() : undefined
}

/** The first part of a link that a person sends to somebody else. */
export function webAddress(): string {
  return isPhoneApp() ? WEB_ADDRESS : window.location.origin
}
