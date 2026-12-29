/** Reads the window that Android itself puts over an app that froze or ended. */
const OUR_APPS = /^app\.tabiki(\.|:|$)/
/** AppNotRespondingDialog.java and AppErrorDialog.java of Android 15 write these titles. */
const TITLE =
  /Window\{[^}]*(Application Not Responding|Application Error): ([\w.:]+)\}/g

export interface SystemWindow {
  readonly app: string
  /** The button that takes the window away and does as little as possible. */
  readonly button: 'aerr_wait' | 'aerr_close'
}

/** Finds the window in the list of `dumpsys window windows`. Our own app comes first. */
export function systemWindow(list: string): SystemWindow | undefined {
  const windows = [...list.matchAll(TITLE)].map(([, kind, app]) => ({
    kind,
    app,
  }))
  const ours = windows.find(({ app }) => OUR_APPS.test(app))
  if (ours)
    throw new Error(
      `Android says that our app has a fault. ${ours.kind}: ${ours.app}`,
    )
  const [first] = windows
  if (!first) return undefined
  const isFrozen = first.kind.endsWith('Responding')
  return { app: first.app, button: isFrozen ? 'aerr_wait' : 'aerr_close' }
}

/** Gives the middle of a button of Android in the words of `uiautomator dump`. */
export function middleOf(screen: string, button: string): readonly number[] {
  const [node] =
    new RegExp(`<node [^>]*resource-id="android:id/${button}"[^>]*>`).exec(
      screen,
    ) ?? []
  const [, ...box] =
    /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node ?? '') ?? []
  if (box.length !== 4) return []
  const [left, top, right, bottom] = box.map(Number)
  return [(left + right) / 2, (top + bottom) / 2].map(Math.round)
}
