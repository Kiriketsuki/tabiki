export interface ShareConfig {
  readonly projectId: string
  readonly apiKey: string
}

/** Returns null when this build has no server. The app then hides all sharing. */
export function readShareConfig(): ShareConfig | null {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim()
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim()
  return projectId && apiKey ? { projectId, apiKey } : null
}
