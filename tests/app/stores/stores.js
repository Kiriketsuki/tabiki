/**
 * Tests each store of the browser inside the shell of the phone app. The page
 * writes at its first start and reads at each later one. It prints one line for
 * the log of the phone.
 */
const FILES = 224
const FILE_BYTES = 150_000
const TICKET_BYTES = 5_000_000
const RUNS = 'stores:runs'

const bytes = (size, seed) => {
  const data = new Uint8Array(size)
  for (let index = 0; index < size; index += 997) data[index] = seed + index
  return data
}
const isSame = (data, size, seed) => {
  const wanted = bytes(size, seed)
  return data.length === size && wanted.every((byte, at) => byte === data[at])
}

function database() {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('stores', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('files')
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })
}
const answerOf = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

/** The saved map: many small files. `base` is the first part of each key. */
const cacheStore = (name, base) => ({
  async write() {
    const cache = await caches.open(name)
    for (let index = 0; index < FILES; index++) {
      await cache.put(
        `${base}/${index}`,
        new Response(bytes(FILE_BYTES, index)),
      )
    }
  },
  async read() {
    const cache = await caches.open(name)
    for (let index = 0; index < FILES; index++) {
      const saved = await cache.match(`${base}/${index}`)
      if (!saved) throw new Error(`File ${index} is gone.`)
      const data = new Uint8Array(await saved.arrayBuffer())
      if (!isSame(data, FILE_BYTES, index))
        throw new Error(`File ${index} differs.`)
    }
  },
})

const STORES = {
  'local storage': {
    write: () => localStorage.setItem('stores:text', 'Tabiki'),
    read() {
      if (localStorage.getItem('stores:text') !== 'Tabiki')
        throw new Error('Gone.')
    },
  },
  'IndexedDB with 5 MB': {
    async write() {
      const files = (await database()).transaction('files', 'readwrite')
      await answerOf(
        files.objectStore('files').put(bytes(TICKET_BYTES, 7).buffer, 'a'),
      )
    },
    async read() {
      const files = (await database()).transaction('files')
      const saved = await answerOf(files.objectStore('files').get('a'))
      if (!saved || !isSame(new Uint8Array(saved), TICKET_BYTES, 7)) {
        throw new Error('Gone.')
      }
    },
  },
  'cache with keys of the page': cacheStore('own', '/__map'),
  'cache with https keys': cacheStore('https', 'https://map.tabiki.invalid'),
  'private files': {
    async write() {
      const folder = await navigator.storage.getDirectory()
      const file = await folder.getFileHandle('ticket', { create: true })
      const writer = await file.createWritable()
      await writer.write(bytes(TICKET_BYTES, 9))
      await writer.close()
    },
    async read() {
      const folder = await navigator.storage.getDirectory()
      const file = await (await folder.getFileHandle('ticket')).getFile()
      const data = new Uint8Array(await file.arrayBuffer())
      if (!isSame(data, TICKET_BYTES, 9)) throw new Error('Differs.')
    },
  },
}

const workerAnswers = (address, options) =>
  new Promise((resolve) => {
    const worker = new Worker(address, options)
    worker.onmessage = () => resolve(true)
    worker.onerror = () => resolve(false)
    setTimeout(() => resolve(false), 5000)
  })

async function facts() {
  const code = 'postMessage(1)'
  const blob = URL.createObjectURL(
    new Blob([code], { type: 'text/javascript' }),
  )
  const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
  const estimate = await navigator.storage?.estimate?.()
  return {
    origin: location.origin,
    browser: navigator.userAgent,
    secure: isSecureContext,
    locks: 'locks' in navigator,
    'service worker': 'serviceWorker' in navigator,
    'random UUID': typeof crypto.randomUUID === 'function',
    encryption: 'subtle' in crypto,
    'two windows': 'BroadcastChannel' in window,
    'share menu': 'share' in navigator,
    WebGL2: !!document.createElement('canvas').getContext('webgl2'),
    WebAssembly: !!(await WebAssembly.compile(wasm)),
    'worker from a blob': await workerAnswers(blob),
    'worker from a file': await workerAnswers('/worker.js', { type: 'module' }),
    'colour mix': CSS.supports('color', 'color-mix(in srgb, red, blue)'),
    'keeps the data': await navigator.storage?.persisted?.(),
    'free space in MB': Math.round((estimate?.quota ?? 0) / 1_000_000),
    'used space in MB': Math.round((estimate?.usage ?? 0) / 1_000_000),
  }
}

async function test() {
  const run = Number(localStorage.getItem(RUNS) ?? 0) + 1
  localStorage.setItem(RUNS, String(run))
  const stores = {}
  for (const [name, store] of Object.entries(STORES)) {
    const start = performance.now()
    try {
      if (run === 1) await store.write()
      await store.read()
      stores[name] = `ok, ${Math.round(performance.now() - start)} ms`
    } catch (error) {
      stores[name] = `FAULT ${error.name}: ${error.message}`
    }
  }
  return { run, stores, facts: await facts() }
}

test()
  .catch((error) => ({ fault: String(error) }))
  .then((result) => {
    document.getElementById('result').textContent = JSON.stringify(
      result,
      null,
      2,
    )
    console.log(`STORES ${JSON.stringify(result)}`)
  })
