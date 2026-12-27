import { randomBytes } from 'node:crypto'
import { FirebaseShareStore } from '@/domains/sharing/services/firebase-share-store'

// A project id that starts with "demo-" can reach no real project.
const PROJECT = 'demo-tabiki'
const PASSWORD = 'a-made-up-password'

function hostOf(name: string): string {
  const host = process.env[name]
  if (!host) throw new Error(`${name} is not set. Run "npm run test:share".`)
  return `http://${host}`
}

const firestore = hostOf('FIRESTORE_EMULATOR_HOST')
const auth = hostOf('FIREBASE_AUTH_EMULATOR_HOST')
const documents = `${firestore}/v1/projects/${PROJECT}/databases/(default)/documents`

/** The emulator lets this token pass each rule, as the Firebase console does. */
export const CONSOLE = 'owner'

export type Fields = Record<string, Record<string, unknown>>

export interface Person {
  readonly id: string
  readonly email: string
  readonly password: string
  readonly token: string
}

export const newShareId = (): string => randomBytes(16).toString('hex')

export const newStore = (fetchImpl?: typeof fetch): FirebaseShareStore =>
  new FirebaseShareStore({
    fetchImpl,
    projectId: PROJECT,
    apiKey: 'made-up-key',
    firestoreUrl: firestore,
    signInUrl: `${auth}/identitytoolkit.googleapis.com`,
    tokenUrl: `${auth}/securetoken.googleapis.com`,
  })

/** Sends a request that the app itself never makes. */
export async function send(
  method: string,
  path: string,
  { token, body }: { token?: string; body?: unknown } = {},
): Promise<{ status: number; data: { fields?: Fields } }> {
  const response = await fetch(`${documents}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return {
    status: response.status,
    data: (await response.json()) as { fields?: Fields },
  }
}

export const live = (owner: string, v: number, size = 100): Fields => ({
  owner: { stringValue: owner },
  v: { integerValue: String(v) },
  state: { stringValue: 'live' },
  body: { bytesValue: randomBytes(size).toString('base64') },
})

export const stopped = (owner: string, v: number): Fields => ({
  owner: { stringValue: owner },
  v: { integerValue: String(v) },
  state: { stringValue: 'stopped' },
})

export const write = async (
  person: Person | null,
  id: string,
  fields: Fields,
): Promise<number> =>
  (
    await send('PATCH', `/shares/${id}`, {
      token: person?.token,
      body: { fields },
    })
  ).status

export async function newPerson(): Promise<Person> {
  const email = `${randomBytes(6).toString('hex')}@example.com`
  const response = await fetch(
    `${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=made-up-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: PASSWORD,
        returnSecureToken: true,
      }),
    },
  )
  const data = (await response.json()) as { localId: string; idToken: string }
  return { id: data.localId, email, password: PASSWORD, token: data.idToken }
}

/** Does the two steps of the host owner in the Firebase console. */
export async function newPlanner(): Promise<Person> {
  const person = await newPerson()
  await send('PATCH', `/planners/${person.id}`, {
    token: CONSOLE,
    body: { fields: {} },
  })
  return person
}
