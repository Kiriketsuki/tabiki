import { fromBase64, toBase64 } from './base64'
import {
  MAX_SHARE_BYTES,
  ShareStoreError,
  type PlannerSession,
  type PutGuard,
  type Share,
  type ShareHead,
  type ShareStore,
} from './share-store'

export const FIRESTORE_URL = 'https://firestore.googleapis.com'

export interface FirebaseShareStoreOptions {
  readonly projectId: string
  /** Names the project. It is not a secret. */
  readonly apiKey: string
  /** The tests use these three to reach the emulators. */
  readonly signInUrl?: string
  readonly tokenUrl?: string
  readonly firestoreUrl?: string
  readonly fetchImpl?: typeof fetch
  readonly now?: () => number
}

interface IdToken {
  readonly refreshToken: string
  readonly value: string
  readonly expiresAt: number
}

type Json = Readonly<Record<string, unknown>>

interface SendOptions {
  readonly method?: string
  readonly idToken?: string
  readonly signal?: AbortSignal
}

interface Answer {
  readonly status: number
  readonly data: Json
}

// One share can have 1.2 MB as text, and a phone abroad can be slow.
const TIMEOUT_MS = 60_000
// A token must live longer than the request that uses it.
const TOKEN_MARGIN_MS = 2 * TIMEOUT_MS

// The network answered and not the server, such as the sign-in page of a hotel.
const NOT_THE_SERVER = 0

const WRONG_PASSWORD =
  /^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL|MISSING_PASSWORD)/

const LOST_ANSWER: Answer = { status: NOT_THE_SERVER, data: {} }

const HEAD_MASK = 'mask.fieldPaths=v&mask.fieldPaths=state'

/** `AbortSignal.any` does the same, but an older iPhone does not have it. */
function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  if (!signal) return timeout
  const both = new AbortController()
  for (const each of [timeout, signal]) {
    if (each.aborted) both.abort()
    each.addEventListener('abort', () => both.abort())
  }
  return both.signal
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null

const asObject = (value: unknown): Json => (isObject(value) ? value : {})

function text(value: unknown): string {
  if (typeof value !== 'string' || value === '') {
    throw new ShareStoreError('unavailable')
  }
  return value
}

function readHead(fields: Json): ShareHead {
  const version = Number(asObject(fields['v'])['integerValue'])
  const state = asObject(fields['state'])['stringValue']
  if (
    !Number.isSafeInteger(version) ||
    version < 1 ||
    (state !== 'live' && state !== 'stopped')
  ) {
    throw new ShareStoreError('unavailable')
  }
  return { version, state }
}

function isHeadOf({ version, state }: Share, fields: unknown): boolean {
  try {
    const head = readHead(asObject(fields))
    return head.version === version && head.state === state
  } catch {
    return false
  }
}

function readShare(fields: Json): Share {
  const { version, state } = readHead(fields)
  if (state === 'stopped') return { version, state }
  const body = text(asObject(fields['body'])['bytesValue'])
  return { version, state, body: fromBase64(body) }
}

function writeShare(owner: string, share: Share): Json {
  return {
    owner: { stringValue: owner },
    v: { integerValue: String(share.version) },
    state: { stringValue: share.state },
    ...(share.state === 'live'
      ? { body: { bytesValue: toBase64(share.body) } }
      : {}),
  }
}

/** Starts the request inside `leave`, and waits for the answer after it. */
async function startWhen<T>(
  leave: PutGuard['leave'],
  start: () => Promise<T>,
): Promise<T> {
  if (!leave) return start()
  const requests: Promise<T>[] = []
  await leave(() => {
    requests.push(start())
  })
  if (requests.length === 0) throw new ShareStoreError('cancelled')
  return requests[0]
}

/** Talks to Firestore and the Firebase sign-in with plain requests. */
export class FirebaseShareStore implements ShareStore {
  readonly #apiKey: string
  readonly #signInUrl: string
  readonly #tokenUrl: string
  readonly #sharesUrl: string
  readonly #fetch: typeof fetch
  readonly #now: () => number
  #idToken: IdToken | null = null

  constructor(options: FirebaseShareStoreOptions) {
    const firestoreUrl = options.firestoreUrl ?? FIRESTORE_URL
    this.#apiKey = options.apiKey
    this.#signInUrl =
      options.signInUrl ?? 'https://identitytoolkit.googleapis.com'
    this.#tokenUrl = options.tokenUrl ?? 'https://securetoken.googleapis.com'
    this.#sharesUrl = `${firestoreUrl}/v1/projects/${options.projectId}/databases/(default)/documents/shares`
    // The browser refuses `fetch` as a method of another object.
    this.#fetch =
      options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init))
    this.#now = options.now ?? Date.now
  }

  async signIn(email: string, password: string): Promise<PlannerSession> {
    const { status, data } = await this.#send(
      `${this.#signInUrl}/v1/accounts:signInWithPassword?key=${this.#apiKey}`,
      { email, password, returnSecureToken: true },
    )
    if (status === 400) {
      const code = asObject(data['error'])['message']
      const isWrong = typeof code === 'string' && WRONG_PASSWORD.test(code)
      throw new ShareStoreError(isWrong ? 'wrong-password' : 'unavailable')
    }
    if (status !== 200) throw new ShareStoreError('unavailable')
    const session = {
      plannerId: text(data['localId']),
      email,
      refreshToken: text(data['refreshToken']),
      signInId: crypto.randomUUID(),
    }
    this.#keepToken(session, data['idToken'], data['expiresIn'])
    return session
  }

  async check(shareId: string): Promise<ShareHead | null> {
    const fields = await this.#read(`${shareId}?${HEAD_MASK}`)
    return fields && readHead(fields)
  }

  async get(shareId: string): Promise<Share | null> {
    const fields = await this.#read(shareId)
    return fields && readShare(fields)
  }

  async put(
    session: PlannerSession,
    shareId: string,
    share: Share,
    { signal, leave }: PutGuard = {},
  ): Promise<PlannerSession> {
    if (share.state === 'live' && share.body.length > MAX_SHARE_BYTES) {
      throw new ShareStoreError('too-large')
    }
    const next = await this.#refresh(session)
    const idToken = this.#idToken?.value
    // With no update mask, Firestore replaces the whole document. The other mask
    // keeps the body out of the answer.
    const url = `${this.#sharesUrl}/${shareId}?${HEAD_MASK}`
    const body = { fields: writeShare(next.plannerId, share) }
    // The new token can take a while, and the planner can act in that time.
    const { status, data } = await startWhen(leave, () => {
      if (signal?.aborted) throw new ShareStoreError('cancelled')
      const options = { method: 'PATCH', idToken, signal }
      return this.#send(url, body, options).catch(() => LOST_ANSWER)
    })
    if (signal?.aborted) throw new ShareStoreError('cancelled')
    if (status === 200 && isHeadOf(share, data['fields'])) return next
    if (status === 401) {
      this.#idToken = null
      throw new ShareStoreError('sign-in-needed')
    }
    // 409 means that another phone published at the same moment.
    if (status === 403 || status === 409) throw new ShareStoreError('refused')
    if (status >= 400 && status < 500) throw new ShareStoreError('unavailable')
    // Nobody knows now if the write arrived, so the server must say it.
    if (await this.#holds(shareId, share)) return next
    throw new ShareStoreError('unconfirmed')
  }

  /** Reads the share again. A lost signal gives the reason `offline`. */
  async #holds(shareId: string, share: Share): Promise<boolean> {
    try {
      if (share.state === 'stopped') {
        const head = await this.check(shareId)
        return head?.state === 'stopped' && head.version === share.version
      }
      const stored = await this.get(shareId)
      // Another phone can have published the same version with other bytes.
      return (
        stored?.state === 'live' &&
        stored.version === share.version &&
        toBase64(stored.body) === toBase64(share.body)
      )
    } catch (error) {
      if (error instanceof ShareStoreError && error.reason === 'offline') {
        throw error
      }
      return false
    }
  }

  async #read(path: string): Promise<Json | null> {
    const { status, data } = await this.#send(`${this.#sharesUrl}/${path}`)
    if (status === 404) return null
    if (status !== 200) throw new ShareStoreError('unavailable')
    return asObject(data['fields'])
  }

  /** Gets a new token for each new hour. The server can also change the session. */
  async #refresh(session: PlannerSession): Promise<PlannerSession> {
    const kept = this.#idToken
    if (
      kept?.refreshToken === session.refreshToken &&
      kept.expiresAt - TOKEN_MARGIN_MS > this.#now()
    ) {
      return session
    }
    const { status, data } = await this.#send(
      `${this.#tokenUrl}/v1/token?key=${this.#apiKey}`,
      { grant_type: 'refresh_token', refresh_token: session.refreshToken },
    )
    // 400 covers a changed password and a planner that the host owner removed.
    if (status === 400) throw new ShareStoreError('sign-in-needed')
    if (status !== 200) throw new ShareStoreError('unavailable')
    const next = { ...session, refreshToken: text(data['refresh_token']) }
    if (text(data['user_id']) !== session.plannerId) {
      throw new ShareStoreError('sign-in-needed')
    }
    this.#keepToken(next, data['id_token'], data['expires_in'])
    return next
  }

  #keepToken(
    { refreshToken }: PlannerSession,
    value: unknown,
    seconds: unknown,
  ): void {
    this.#idToken = {
      refreshToken,
      value: text(value),
      expiresAt: this.#now() + Number(seconds) * 1000,
    }
  }

  async #send(
    url: string,
    body?: Json,
    { method = 'POST', idToken, signal }: SendOptions = {},
  ): Promise<Answer> {
    const request: RequestInit = {
      // A saved answer would hide a new version.
      cache: 'no-store',
      signal: withTimeout(signal),
      ...(body
        ? {
            method,
            headers: {
              'Content-Type': 'application/json',
              ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
            },
            body: JSON.stringify(body),
          }
        : {}),
    }
    try {
      const response = await this.#fetch(url, request)
      const answer = await response.text()
      const data = parse(answer)
      // Google repeats the status in each error. Any other page does not.
      const isServer =
        response.ok || asObject(data['error'])['code'] === response.status
      return { status: isServer ? response.status : NOT_THE_SERVER, data }
    } catch {
      throw new ShareStoreError('offline')
    }
  }
}

function parse(answer: string): Json {
  try {
    return asObject(JSON.parse(answer))
  } catch {
    // An error page is not JSON. The status then says enough.
    return {}
  }
}
