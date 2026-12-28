/**
 * Changes the copy of the pages inside a phone app. Capacitor runs this after each
 * `cap copy` and `cap sync`, through the script "capacitor:copy:after".
 *
 * On the web, the server sends the rule that names each address the app may
 * contact. A phone app has no server, so its page holds the same rule. The offline
 * copy goes away, because the phone app already holds every page.
 */
import {
  copyFileSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const PAGES = {
  android: 'android/app/src/main/assets/public',
  ios: 'ios/App/App/public',
}
const ICON = {
  android: 'android/app/src/main/res/drawable/ic_app.xml',
  ios: 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
}

export function phoneIcon(platform, kind = 'test') {
  if (kind !== 'test' && kind !== 'store') throw new Error('Unknown app.')
  const extension = platform === 'android' ? 'xml' : 'png'
  return `scripts/phone-icons/${kind}.${extension}`
}

const FIRST_LINE = '<meta charset="UTF-8" />'
const WINDOWS = ' Closing other Tabiki windows can help.'
const OFFLINE_COPY = /^(sw|workbox-\w+)\.js$/

/** The rule of the web server. A page cannot hold a rule with a quote in it. */
export function contentRule(firebase) {
  const rule = firebase.hosting.headers
    .flatMap(({ headers }) => headers)
    .find(({ key }) => key === 'Content-Security-Policy')?.value
  if (!rule || rule.includes('"')) throw new Error('No usable content rule.')
  return rule
}

/** The rule stands before each script, because it covers only what follows it. */
export function withRule(html, rule) {
  if (!html.includes(FIRST_LINE)) throw new Error('The page has a new start.')
  return html.replace(
    FIRST_LINE,
    `${FIRST_LINE}\n    <meta http-equiv="Content-Security-Policy" content="${rule}" />`,
  )
}

/** A phone app has only one window, so this advice helps nobody. */
export function withoutWindows(html) {
  if (!html.includes(WINDOWS)) throw new Error('The page has a new advice.')
  return html.replace(WINDOWS, '')
}

function change(folder) {
  copyFileSync('build/licences/web.json', join(folder, 'web-licences.json'))
  const page = join(folder, 'index.html')
  const firebase = JSON.parse(readFileSync('firebase.json', 'utf8'))
  writeFileSync(
    page,
    withRule(withoutWindows(readFileSync(page, 'utf8')), contentRule(firebase)),
  )
  for (const name of readdirSync(folder)) {
    if (OFFLINE_COPY.test(name)) rmSync(join(folder, name))
  }
}

const platform = process.env['CAPACITOR_PLATFORM_NAME']
if (platform) {
  if (!PAGES[platform]) throw new Error(`Unknown phone: ${platform}`)
  copyFileSync(phoneIcon(platform, process.env.TABIKI_APP), ICON[platform])
  change(PAGES[platform])
}
