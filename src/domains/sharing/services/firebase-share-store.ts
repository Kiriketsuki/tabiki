import { strFromU8 } from 'fflate'
import {
  MAX_SHARE_BYTES,
  ShareStoreError,
  type PlannerSession,
  type Share,
  type ShareHead,
  type ShareStore,
} from './share-store'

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

// One share can have 1.2 MB as text, and a phone abroad can be slow.
const TIMEOUT_MS = 60_000
// A token must live longer than the request that uses it.
const TOKEN_MARGIN_MS = 2 * TIMEOUT_MS

const WRONG_PASSWORD =
  /^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL|MISSING_PASSWORD)/

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null

const asObject = (value: unknown): Json => (isObject(value) ? value : {})

function text(value: unknown): string {
  if (typeof value !== 'string' || value === '') {
    throw new ShareStoreError('unavailable')
  }
  return value
}

const toBase64 = (bytes: Uint8Array): string => btoa(strFromU8(bytes, true))

const fromBase64 = (value: string): Uint8Array =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0))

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
    const firestoreUrl =
      options.firestoreUrl ?? 'https://firestore.googleapis.com'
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
      refreshToken: text(data['refreshToken']),
    }
    this.#keepToken(session, data['idToken'], data['expiresIn'])
    return session
  }

  async check(shareId: string): Promise<ShareHead | null> {
    const fields = await this.#read(
      `${shareId}?mask.fieldPaths=v&mask.fieldPaths=state`,
    )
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
  ): Promise<PlannerSession> {
    if (share.state === 'live' && share.body.length > MAX_SHARE_BYTES) {
      throw new ShareStoreError('too-large')
    }
    const next = await this.#refresh(session)
    // With no field mask, Firestore replaces the whole document.
    const { status } = await this.#send(
      `${this.#sharesUrl}/${shareId}`,
      { fields: writeShare(next.plannerId, share) },
      { method: 'PATCH', idToken: this.#idToken?.value },
    )
    if (status === 200) return next
    if (status === 401) {
      this.#idToken = null
      throw new ShareStoreError('sign-in-needed')
    }
    // 409 means that another phone published at the same moment.
    throw new ShareStoreError(
      status === 403 || status === 409 ? 'refused' : 'unavailable',
    )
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
    const next = {
      plannerId: text(data['user_id']),
      refreshToken: text(data['refresh_token']),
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
    { method = 'POST', idToken }: { method?: string; idToken?: string } = {},
  ): Promise<{ readonly status: number; readonly data: Json }> {
    const request: RequestInit = {
      // A saved answer would hide a new version.
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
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
      return { status: response.status, data: parse(answer) }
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
