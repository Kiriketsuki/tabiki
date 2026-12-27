import type { SessionStorage } from './publish-service'
import type { PlannerSession } from './share-store'

// Local storage and not the database, because the backup copies the database. A
// person with the backup file must not get the sign-in.
const KEY = 'tabiki:planner-session'

function isSession(value: unknown): value is PlannerSession {
  const session = value as Partial<PlannerSession> | null
  return (
    typeof session?.plannerId === 'string' &&
    typeof session.email === 'string' &&
    typeof session.refreshToken === 'string' &&
    typeof session.signInId === 'string'
  )
}

export const plannerSessions: SessionStorage = {
  load() {
    try {
      const session: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      return isSession(session) ? session : null
    } catch {
      return null
    }
  },
  save(session) {
    if (session) localStorage.setItem(KEY, JSON.stringify(session))
    else localStorage.removeItem(KEY)
  },
}
