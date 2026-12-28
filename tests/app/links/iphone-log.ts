import { sections } from './audit'

/** A complete Apple crash has a 309 header followed by its own JSON object. */
export function isIphoneCrash(
  report: string,
  app: string,
  pid: number,
): boolean {
  const end = report.indexOf('\n')
  if (end < 0) return false
  try {
    const header = JSON.parse(report.slice(0, end)) as {
      bug_type?: string
      bundleID?: string
    }
    if (header.bug_type !== '309') return false
    const crash = JSON.parse(report.slice(end)) as {
      pid?: number
      bundleInfo?: { CFBundleIdentifier?: string }
      threads?: unknown[]
    }
    return (
      crash.pid === pid &&
      (crash.bundleInfo?.CFBundleIdentifier ?? header.bundleID) === app &&
      Array.isArray(crash.threads) &&
      crash.threads.length > 0
    )
  } catch {
    // ReportCrash may still be writing.
    return false
  }
}

// These are harmless control words for a second receiver with no WebView.
export const controlWords = {
  link: 'control-fragment-for-a-plain-receiver',
  public: 'public-word-from-a-plain-receiver',
  private: 'private-word-from-a-plain-receiver',
}

const known = [
  'App',
  'App.debug.dylib',
  'Chat',
  'Control',
  'Capacitor',
  'UIKitCore',
  'WebKit',
  'WebCore',
  'CFNetwork',
  'Foundation',
  'CoreFoundation',
  'CoreServices',
  'SpringBoard',
  'SpringBoardHome',
  'lsd',
  'runningboardd',
  'frontboardd',
  'FrontBoard',
  'FrontBoardServices',
  'LaunchServices',
  'SafariServices',
  'com.apple.WebKit.WebContent',
  'com.apple.WebKit.Networking',
  'ReportCrash',
  'com.apple.UIKit',
  'com.apple.launchservices',
  'com.apple.FrontBoard',
  'com.apple.springboard',
  'com.apple.WebKit',
  'default',
  'connection',
  'general',
  'lifecycle',
  'SceneLifecycle',
  'test.tabiki.control',
  'markers',
  'Default',
  'Info',
  'Debug',
  'Error',
  'Fault',
]
const label = (input: unknown) =>
  known.find(
    (item) =>
      typeof input === 'string' &&
      (input === item || input.endsWith('/' + item)),
  ) ?? 'other'

/** Identify the source without quoting even one field from a phone log. */
export class IphoneLog {
  readonly #counts = new Map<string, number>()
  readonly #patterns = new Map<string, number>()
  readonly #markers: [string, string[]][]
  openedAt = Number.POSITIVE_INFINITY

  constructor(live: string, stopped: string) {
    this.#markers = [
      ['live', sections(live)],
      ['stopped', sections(stopped)],
      ['control link', [controlWords.link]],
      ['public marker', [controlWords.public]],
      ['private marker', [controlWords.private]],
    ]
  }

  read(line: string, source: 'stream' | 'saved' = 'saved') {
    const hits = this.#markers.filter(([, words]) =>
      words.some((word) => line.includes(word)),
    )
    if (!hits.length) return
    let record: Record<string, unknown>
    try {
      record = JSON.parse(line) as Record<string, unknown>
    } catch {
      record = {}
    }
    const pattern =
      typeof record.formatString === 'string' ? record.formatString : ''
    // Use a number for each distinct pattern. Never print a pattern or a field.
    if (!this.#patterns.has(pattern))
      this.#patterns.set(pattern, this.#patterns.size + 1)
    const visibility =
      [
        /%\{[^}]*public/.test(pattern) && 'public',
        /%\{[^}]*(private|sensitive)/.test(pattern) && 'private',
      ]
        .filter(Boolean)
        .join('+') || (pattern ? 'implicit' : 'unknown')
    const time = Date.parse(
      typeof record.timestamp === 'string' ? record.timestamp : '',
    )
    const stage = Number.isNaN(time)
      ? 'unknown time'
      : time < this.openedAt
        ? 'before choice'
        : 'after choice'
    const kind = /tabiki-(check|control):/.test(line)
      ? 'scheme'
      : /https:.*tabiki/.test(line)
        ? 'web'
        : /link_secret|INSERT INTO/.test(line)
          ? 'database'
          : /TO JS|IncomingLinks/.test(line)
            ? 'bridge'
            : 'other'
    for (const [name, words] of hits) {
      const key = [
        source,
        name,
        words.every((word) => line.includes(word)) ? 'whole' : 'part',
        stage,
        label(record.processImagePath),
        label(record.senderImagePath),
        label(record.subsystem),
        label(record.category),
        label(record.messageType),
        'pattern ' + this.#patterns.get(pattern),
        visibility,
        kind,
      ].join(' / ')
      this.#counts.set(key, (this.#counts.get(key) ?? 0) + 1)
    }
  }

  summary() {
    return Array.from(
      this.#counts,
      ([group, count]) => 'Log count ' + count + ' / ' + group,
    ).join('\n')
  }
}
