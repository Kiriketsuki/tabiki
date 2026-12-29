// Publish runs this on a clean checkout, after it downloads the site.
// Its artifact leaves out hidden folders. Make .well-known only here.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The public certificate of the signed Tabiki Test APK. See docs/hosting.md.
const TEST_CERTIFICATE =
  'DC:7E:C7:36:68:4B:3D:8E:7B:D5:D4:49:D1:C2:79:5C:DB:8F:2E:7F:B5:D5:BB:88:C8:9E:09:C7:78:87:29:27'

function android(name, certificates) {
  const fingerprint = /^([A-F0-9]{2}:){31}[A-F0-9]{2}$/
  if (
    certificates.some((value) => !fingerprint.test(value)) ||
    new Set(certificates).size !== certificates.length
  ) {
    throw new Error('Check the SHA-256 fingerprints of the app in Google Play.')
  }
  return {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: name,
      sha256_cert_fingerprints: certificates,
    },
  }
}

function apple(prefix) {
  if (!/^[A-Z0-9]{10}$/.test(prefix)) {
    throw new Error('Check the App ID prefix at Apple.')
  }
  return {
    applinks: {
      details: [
        {
          appIDs: [`${prefix}.app.tabiki`, `${prefix}.app.tabiki.test`],
          components: [{ '/': '/s' }, { '/': '/s/' }],
        },
      ],
    },
  }
}

function prepare() {
  const play = (process.env.PLAY_APP_SHA256 ?? '')
    .split(',')
    .map((part) => part.trim().toUpperCase())
  if (play.length !== 3 || play.includes(TEST_CERTIFICATE))
    throw new Error('Add the three app signing certificates from Google Play.')
  const apps = [
    android('app.tabiki.test', [TEST_CERTIFICATE]),
    android('app.tabiki', play),
  ]
  const files = new Map([['assetlinks.json', apps]])
  if (process.env.PUBLISH_APPLE_LINKS === 'true')
    files.set(
      'apple-app-site-association',
      apple(process.env.APPLE_APP_ID_PREFIX?.trim() ?? ''),
    )

  const config = JSON.parse(readFileSync('firebase.json', 'utf8'))
  const { hosting } = config
  // Firebase must serve these exact files. Leave all other hidden files out.
  hosting.appAssociation = 'NONE'
  hosting.ignore = hosting.ignore.flatMap((rule) =>
    rule === '**/.*' ? ['**/.!(well-known)', '**/.!(well-known)/**'] : [rule],
  )
  const page = hosting.rewrites.find((rule) => rule.source === '!/assets/**')
  if (!page) throw new Error('Check the rewrite for the first page.')
  page.source = '!/{assets,.well-known}/**'
  const folder = join(hosting.public, '.well-known')
  mkdirSync(folder)
  for (const [name, data] of files) {
    writeFileSync(join(folder, name), JSON.stringify(data))
    hosting.headers.push({
      source: '/.well-known/' + name,
      headers: [{ key: 'Content-Type', value: 'application/json' }],
    })
  }
  writeFileSync('firebase.json', JSON.stringify(config))
}

if (process.env.PUBLISH_APP_LINKS === 'true') prepare()
