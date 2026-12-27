import type { PDFPageProxy } from 'pdfjs-dist'
import viewerUrl from 'pdfjs-dist/legacy/build/pdf.min.mjs?url'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { cacheKey } from '@/shared/cache-key'
import { storageAdvice } from '@/shared/db/storage-full'

type Resource = {
  kind: 'cMapUrl' | 'standardFontDataUrl' | 'wasmUrl'
  filename: string
}
type Paths = Record<Resource['kind'], string>

// Keep both minified files intact. A second build adds about 16 KB.
function viewer(): Promise<typeof import('pdfjs-dist')> {
  return import(/* @vite-ignore */ viewerUrl)
}

const cacheName = 'tabiki-pdf'
let cleaned = false

async function removeOldFiles() {
  if (cleaned || import.meta.env.DEV || !navigator.onLine) return
  const { version } = await viewer()
  const cache = await caches.open(cacheName)
  for (const key of await cache.keys()) {
    const path = new URL(key.url).pathname
    const saved = /^\/assets\/pdfjs\/(\d+\.\d+\.\d+)\//.exec(path)?.[1]
    // A tab that stayed open through an update must leave newer files alone.
    if (saved && saved.localeCompare(version, 'en', { numeric: true }) < 0) {
      await cache.delete(key)
    }
  }
  cleaned = true
}

// A server can answer with a web page in place of a missing file. The type does
// not tell, because Firebase sends a compressed font map as text/html.
function isWebPage(bytes: Uint8Array): boolean {
  const start = new TextDecoder().decode(bytes.subarray(0, 100))
  return /^\s*<(?:!doctype|html)/i.test(start)
}

// The first tab can add a ticket before a service worker controls the page.
// Only library files enter this cache. Ticket bytes stay in the attachment store.
async function loadResource(
  paths: Paths,
  { kind, filename }: Resource,
  uncached: () => void,
) {
  if (!Object.hasOwn(paths, kind) || !/^[\w.-]+$/.test(filename))
    throw new Error('Unknown PDF resource')
  const url = paths[kind] + filename
  let cache: Cache | undefined
  try {
    cache = await caches.open(cacheName)
    const saved = await cache.match(cacheKey(url))
    if (saved) return new Uint8Array(await saved.arrayBuffer())
  } catch (error) {
    storageAdvice(error)
    uncached()
  }
  const response = await fetch(url)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!response.ok || isWebPage(bytes)) throw new Error('Missing PDF resource')
  if (cache) {
    await cache.put(cacheKey(url), new Response(bytes)).catch((error) => {
      storageAdvice(error)
      uncached()
    })
  }
  return bytes
}

export async function openTicket(
  data: ArrayBuffer,
  missing: () => void,
  uncached: () => void = () => undefined,
) {
  const { getDocument, GlobalWorkerOptions, version } = await viewer()
  GlobalWorkerOptions.workerSrc = workerUrl
  const root = import.meta.env.DEV
    ? '/node_modules/pdfjs-dist/'
    : `/assets/pdfjs/${version}/`
  const paths = {
    cMapUrl: root + 'cmaps/',
    standardFontDataUrl: root + 'standard_fonts/',
    wasmUrl: root + 'wasm/',
  }
  // PDF.js can silently skip a missing font or image and finish a blank page.
  // Handle resource requests here so the viewer can tell the person what happened.
  return getDocument({
    data,
    ...paths,
    cMapPacked: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    stopAtErrors: true,
    BinaryDataFactory: class {
      async fetch(resource: Resource) {
        try {
          return await loadResource(paths, resource, uncached)
        } catch (error) {
          missing()
          throw error
        }
      }
    },
  })
}

// Check narrow strips so a phone never needs a second full-size bitmap.
// Only inspect the page instructions if the whole canvas is white.
export async function missingInk(
  canvas: HTMLCanvasElement,
  page: PDFPageProxy,
) {
  const context = canvas.getContext('2d')!
  for (let y = 0; y < canvas.height; y += 32) {
    const rows = Math.min(32, canvas.height - y)
    const { data } = context.getImageData(0, y, canvas.width, rows)
    const pixels = new Uint32Array(data.buffer)
    for (const pixel of pixels) {
      if (pixel !== 0xffffffff) return false
    }
  }
  const { OPS } = await viewer()
  const { fnArray } = await page.getOperatorList()
  return Object.entries(OPS).some(
    ([name, code]) =>
      (/show.*Text/i.test(name) || /^paint.*Image/.test(name)) &&
      fnArray.includes(code),
  )
}

// PDF.js sends page instructions before it finishes decoding images. Wait for
// the same objects as the renderer before cleaning up the page and its worker.
async function preparePage(page: PDFPageProxy) {
  const { OPS } = await viewer()
  const { fnArray, argsArray } = await page.getOperatorList()
  for (let i = 0; i < fnArray.length; i++) {
    if (fnArray[i] !== OPS.dependency) continue
    for (const id of argsArray[i] as string[]) {
      // PDF.js shares objects with a g_ prefix across the document.
      const objects = id.startsWith('g_') ? page.commonObjs : page.objs
      const data = await new Promise<unknown>((resolve, reject) => {
        objects.get(id, resolve, reject)
      })
      if (data === null) throw new Error('PDF image could not be decoded')
    }
  }
}

// Read each page in turn without keeping a canvas or a second copy of the ticket.
export async function prepareTicket(file: Blob) {
  let complete = true
  const incomplete = () => {
    complete = false
  }
  const task = await openTicket(
    await file.arrayBuffer(),
    incomplete,
    incomplete,
  )
  try {
    const pdf = await task.promise
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      await preparePage(page)
      page.cleanup()
    }
    if (complete) await removeOldFiles().catch(storageAdvice)
    return complete
  } finally {
    await task.destroy()
  }
}
