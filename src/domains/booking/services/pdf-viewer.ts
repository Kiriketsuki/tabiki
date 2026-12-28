import viewerUrl from 'pdfjs-dist/legacy/build/pdf.min.mjs?url'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { cacheKey } from '@/shared/cache-key'
import { logger } from '@/shared/logger'
import { isPhoneApp } from '@/shared/phone-app'

// The viewer is large, so it is not in the offline copy. The phone gets it with its
// first PDF and keeps it. pdf-viewer-worker.js gives it to the page and keeps it
// through an update.

const CACHE = 'tabiki-pdf-viewer'
const FILES = [viewerUrl, workerUrl]
/** A signal that just came back is often weak, so the first request can fail. */
const TRY_AGAIN_AFTER_MS = [2_000, 8_000]

export const VIEWER_NEEDS_SIGNAL =
  'Tabiki can show this PDF as soon as you have a signal.'

/** The phone has no viewer yet, and it does not load now. */
export class ViewerMissingError extends Error {}

/** The phone app holds the viewer in its package. */
const isBuiltIn = () => import.meta.env.DEV || isPhoneApp()

/**
 * A server can answer with a web page in place of a missing file. The type does not
 * tell, because Firebase sends a compressed font map as text/html.
 */
export function isWebPage(bytes: Uint8Array): boolean {
  const start = new TextDecoder().decode(bytes.subarray(0, 100))
  return /^\s*<(?:!doctype|html)/i.test(start)
}

export async function hasViewer(): Promise<boolean> {
  if (isBuiltIn()) return true
  try {
    const cache = await caches.open(CACHE)
    const found = await Promise.all(
      FILES.map((file) => cache.match(cacheKey(file))),
    )
    return found.every(Boolean)
  } catch {
    return false
  }
}

async function loadFile(file: string): Promise<Response> {
  const response = await fetch(file).catch((cause: unknown) => {
    throw new ViewerMissingError('The PDF viewer does not load.', { cause })
  })
  const bytes = new Uint8Array(await response.clone().arrayBuffer())
  if (!response.ok || isWebPage(bytes))
    throw new ViewerMissingError('The server has no PDF viewer.')
  return response
}

async function loadAnswers(): Promise<Response[]> {
  for (const pause of TRY_AGAIN_AFTER_MS) {
    try {
      return await Promise.all(FILES.map(loadFile))
    } catch (error) {
      if (!navigator.onLine) throw error
      await new Promise((resolve) => setTimeout(resolve, pause))
    }
  }
  return Promise.all(FILES.map(loadFile))
}

async function loadFiles(): Promise<boolean> {
  if (await hasViewer()) return true
  const answers = await loadAnswers()
  try {
    const cache = await caches.open(CACHE)
    await Promise.all(
      answers.map((answer, index) => cache.put(cacheKey(FILES[index]), answer)),
    )
  } catch (error) {
    // The ticket opens now, but the phone does not keep the viewer for a flight.
    logger.error('[tickets] the phone did not keep the PDF viewer', error)
    return false
  }
  // A new version can wait or install already, and it can need another viewer. It
  // looked for a PDF before this one came.
  const current = await navigator.serviceWorker?.getRegistration()
  for (const next of [current?.installing, current?.waiting]) {
    next?.postMessage({ type: 'KEEP_PDF_VIEWER' })
  }
  return true
}

let loading: Promise<boolean> | undefined

/**
 * Loads the viewer when the phone does not have it. The answer tells if the phone also
 * keeps it. It throws a ViewerMissingError when the viewer does not load.
 */
export function keepViewer(): Promise<boolean> {
  if (isBuiltIn()) return Promise.resolve(true)
  loading ??= loadFiles().finally(() => {
    loading = undefined
  })
  return loading
}

export const viewerWorkerUrl = workerUrl

let viewer: typeof import('pdfjs-dist') | undefined

/** Keep both minified files intact. A second build adds about 16 KB. */
export async function openViewer(): Promise<typeof import('pdfjs-dist')> {
  if (viewer) return viewer
  // A browser can remember an import that failed, so the files must be there before.
  await keepViewer()
  viewer = (await import(
    /* @vite-ignore */ viewerUrl
  )) as typeof import('pdfjs-dist')
  return viewer
}
