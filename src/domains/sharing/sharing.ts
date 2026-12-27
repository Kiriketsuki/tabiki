import { markRaw, type InjectionKey } from 'vue'
import { storageAdvice } from '@/shared/db/storage-full'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { ShareRepository } from './repositories/ShareRepository'
import { FirebaseShareStore } from './services/firebase-share-store'
import { otherWindows, type OtherWindows } from './services/other-windows'
import { plannerSessions } from './services/planner-session'
import { PublishService, type SessionStorage } from './services/publish-service'
import type { ShareStore } from './services/share-store'

export interface Sharing {
  readonly publisher: PublishService
  readonly store: ShareStore
  readonly sessions: SessionStorage
  readonly windows: OtherWindows
}

/** The tests put their own server here. */
export const SHARING_KEY: InjectionKey<Sharing> = Symbol('sharing')

export function createSharing(
  db: ISqliteAdapter,
  store: ShareStore,
  sessions: SessionStorage,
): Sharing {
  const windows = otherWindows()
  const publisher = new PublishService({
    shares: new ShareRepository(db),
    store,
    sessions,
    onWorkEnd: (tripId) => windows.tell(tripId),
  })
  // A Vue proxy cannot reach the private fields of these classes.
  return markRaw({ publisher, store, sessions, windows })
}

const perDatabase = new WeakMap<ISqliteAdapter, Sharing>()

/**
 * Returns the same object each time, so that two parts of the app never publish one
 * trip at the same moment. Null means that this build has no server.
 */
export function sharingFor(db: ISqliteAdapter): Sharing | null {
  const existing = perDatabase.get(db)
  if (existing) return existing
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim()
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim()
  if (!projectId || !apiKey) return null
  const store = new FirebaseShareStore({ projectId, apiKey })
  const sharing = createSharing(db, store, plannerSessions)
  perDatabase.set(db, sharing)
  return sharing
}

/** A server can fail with a good signal, and then no event tells the app. */
const RETRY_MS = 60_000

/**
 * Sends a waiting publish or stop at the start, when the signal comes back, when the
 * person returns to the app, and each minute.
 */
export function keepSending({ publisher }: Sharing): void {
  const send = () => {
    publisher.resumeAll().catch((error: unknown) => {
      storageAdvice(error)
      console.error('Tabiki could not send a waiting publish or stop', error)
    })
  }
  window.addEventListener('online', send)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') send()
  })
  window.setInterval(send, RETRY_MS)
  send()
}

export function startSharing(db: ISqliteAdapter): void {
  const sharing = sharingFor(db)
  if (sharing) keepSending(sharing)
}
