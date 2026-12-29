import {
  chooseOnPhone,
  isSignInId,
  openPhoneChoices,
  phoneChoice,
  PhoneChoiceFull,
  phoneStillAllows,
  type PhoneDecisions,
} from '@/shared/phone-choices'
import { isPhoneApp } from '@/shared/phone-app'
import type { SessionStorage } from './publish-service'
import { ShareStoreError, type PlannerSession } from './share-store'

// The page holds the credentials. The private phone record only knows the random
// name of the one sign-in that the person has chosen to keep.
const KEY = 'tabiki:planner-session'

function readPage(): PlannerSession | null {
  const copy = localStorage.getItem(KEY)
  let value: unknown
  try {
    value = JSON.parse(copy ?? 'null')
  } catch {
    return null
  }
  const session = value as Partial<PlannerSession> | null
  if (
    typeof session?.plannerId === 'string' &&
    typeof session.email === 'string' &&
    typeof session.refreshToken === 'string' &&
    typeof session.signInId === 'string'
  )
    return session as PlannerSession
  return null
}

/** Delete only the copy checked before the phone answered. */
export function forgetPhoneSession(id: string) {
  try {
    if (readPage()?.signInId === id) localStorage.removeItem(KEY)
  } catch {
    // The durable choice still applies. The next start checks the page again.
  }
}

export async function startPhoneChoices(
  phone: PhoneDecisions,
): Promise<boolean> {
  let adopt: string | undefined
  try {
    const previous = readPage()
    adopt = previous && isSignInId(previous.signInId) ? previous.signInId : '-'
  } catch {
    // Never turn a read failure into a sign-out or adopt an uncertain sign-in.
  }
  try {
    await openPhoneChoices(phone, adopt)
    const choice = phoneChoice()
    if (!choice) return false
    if (
      choice.generation !== '?' &&
      adopt &&
      adopt !== '-' &&
      choice.signInId !== adopt
    )
      forgetPhoneSession(adopt)
    return true
  } catch {
    return false
  }
}

async function change(next: Promise<PlannerSession> | null) {
  const before = phoneChoice()
  const session = next ? await next : null
  if (session && !isSignInId(session.signInId))
    throw new ShareStoreError('cancelled')
  const previous = session ? localStorage.getItem(KEY) : null
  try {
    await chooseOnPhone(before, session?.signInId ?? '-')
  } catch (error) {
    if (error instanceof PhoneChoiceFull)
      throw new ShareStoreError(session ? 'phone-full' : 'still-signed-in')
    throw new ShareStoreError('phone-choice')
  }
  if (!session) {
    if (before) forgetPhoneSession(before.signInId)
    return
  }
  // A newer screen may already have acted on the saved decision before the
  // old screen received the answer. Check both the phone and the page.
  await verify(session.signInId)
  if (localStorage.getItem(KEY) !== previous)
    throw new ShareStoreError('cancelled')
  store(session)
}

async function verify(signInId: string) {
  try {
    if (await phoneStillAllows(signInId)) return
  } catch {
    throw new ShareStoreError('phone-choice')
  }
  throw new ShareStoreError('cancelled')
}

function store(session: PlannerSession | null) {
  if (
    isPhoneApp() &&
    ((session && !isSignInId(session.signInId)) ||
      phoneChoice()?.signInId !== (session?.signInId ?? '-'))
  )
    throw new ShareStoreError('cancelled')
  if (session) localStorage.setItem(KEY, JSON.stringify(session))
  else localStorage.removeItem(KEY)
}

export const plannerSessions: SessionStorage = {
  load() {
    try {
      const session = readPage()
      if (
        session &&
        isPhoneApp() &&
        (!isSignInId(session.signInId) ||
          session.signInId !== phoneChoice()?.signInId)
      )
        return null
      return session
    } catch {
      return null
    }
  },
  save: store,
  get change() {
    return isPhoneApp() ? change : undefined
  },
  get verify() {
    return isPhoneApp() ? verify : undefined
  },
}
