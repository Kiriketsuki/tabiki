import { MAX_TILES } from './saved-area'

export const PLANET = 'https://tiles.openfreemap.org/planet'
export const MAX_BYTES = 50_000_000
const METADATA_LIMIT = 65_536
/** A question for a size has no body, so many of them fit into a slow signal. */
const SIZES_AT_ONCE = 12
const TILES_AT_ONCE = 4
export interface DownloadOptions {
  signal?: AbortSignal
  progress?: (completed: number, total: number, bytes: number) => void
  /** The sizes come before the first part of the map. */
  sized?: (checked: number) => void
  request?: (url: string, init: RequestInit) => Promise<Response>
}

export function validTile(key: string) {
  if (typeof key !== 'string' || !/^\d{1,2}\/\d{1,5}\/\d{1,5}$/.test(key))
    return false
  const [z, x, y] = key.split('/').map(Number)
  return z <= 14 && x < 2 ** z && y < 2 ** z && key === `${z}/${x}/${y}`
}

function lengthOf(response: Response) {
  const raw = response.headers.get('Content-Length')
  if (!raw || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
    throw new Error('The provider gave no valid tile size.')
  return Number(raw)
}

export function validVersion(value: unknown): value is string {
  return typeof value === 'string' && /^\d{8}_\d{6}_pt$/.test(value)
}

async function source(response: Response) {
  // TileJSON can use chunked transfer. Reserve the full allowance in that case.
  const reserved = response.headers.has('Content-Length')
    ? lengthOf(response)
    : METADATA_LIMIT
  if (reserved > METADATA_LIMIT || !response.body)
    throw new Error('Invalid map metadata.')
  const reader = response.body.getReader()
  const buffer = new Uint8Array(METADATA_LIMIT)
  let used = 0
  for (;;) {
    const { value, done } = await reader.read().catch(networkFailure)
    if (done) break
    if (used + value.length > buffer.length) {
      await reader.cancel()
      throw new Error('Map metadata exceeds the limit.')
    }
    buffer.set(value, used)
    used += value.length
  }
  const json = JSON.parse(
    new TextDecoder().decode(buffer.subarray(0, used)),
  ) as { tiles?: unknown }
  const template = Array.isArray(json?.tiles) ? String(json.tiles[0]) : ''
  const version = template.split('/')[4]
  if (
    !validVersion(version) ||
    template !== `${PLANET}/${version}/{z}/{x}/{y}.pbf`
  )
    throw new Error('Unknown map source.')
  return {
    version,
    reserved,
    metadataBytes: response.headers.has('Content-Length') ? reserved : null,
  }
}

export class AreaTooLarge extends Error {}
export class TemporaryFailure extends Error {}

async function retry<T>(
  signal: AbortSignal,
  reserve: () => void,
  run: () => Promise<T>,
) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    try {
      return await run()
    } catch (error) {
      signal.throwIfAborted()
      if (!(error instanceof TemporaryFailure) || attempt === 3) throw error
      reserve()
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', done)
          resolve()
        }
        const timer = setTimeout(done, 150 * 2 ** attempt)
        signal.addEventListener('abort', done, { once: true })
      })
    }
  }
}

function networkFailure(error: unknown): never {
  if (error instanceof Error && error.name === 'AbortError') throw error
  throw new TemporaryFailure('The map request failed.', { cause: error })
}

function empty(response: Response) {
  return response.status === 204 || response.status === 404
}

export async function downloadTiles(
  keys: readonly string[],
  write: (key: string, data: ArrayBuffer) => Promise<void>,
  { signal, progress, sized, request = fetch }: DownloadOptions = {},
) {
  const tiles = [...keys]
  if (tiles.length > MAX_TILES)
    throw new AreaTooLarge('Choose a smaller area of up to 3,000 tiles.')
  if (
    !tiles.length ||
    !tiles.every(validTile) ||
    new Set(tiles).size !== tiles.length
  )
    throw new Error('Invalid map area.')

  const controller = new AbortController()
  const abort = () => controller.abort(signal?.reason)
  signal?.throwIfAborted()
  signal?.addEventListener('abort', abort, { once: true })
  async function send(url: string, method = 'GET') {
    controller.signal.throwIfAborted()
    const response = await request(url, {
      method,
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'strict-origin',
      cache: 'no-store',
      redirect: 'error',
    }).catch(networkFailure)
    if (response.status >= 500) {
      void response.body?.cancel().catch(() => {})
      throw new TemporaryFailure('The map provider could not send the map.')
    }
    if (response.status !== 200 && (url === PLANET || !empty(response)))
      throw new Error('The map provider could not send the map.')
    return response
  }

  async function pool(atOnce: number, task: (key: string) => Promise<void>) {
    let index = 0
    async function worker() {
      try {
        while (index < tiles.length && !controller.signal.aborted)
          await task(tiles[index++])
      } catch (error) {
        controller.abort(error)
      }
    }
    await Promise.all(Array.from({ length: atOnce }, worker))
    controller.signal.throwIfAborted()
  }

  let downloadBytes = 0
  function reserve(bytes: number) {
    if (downloadBytes + bytes > MAX_BYTES)
      throw new AreaTooLarge('Choose a smaller area under 50 MB.')
    downloadBytes += bytes
  }
  try {
    const { version, reserved, metadataBytes } = await retry(
      controller.signal,
      () => reserve(METADATA_LIMIT),
      async () => source(await send(PLANET)),
    )
    reserve(reserved)
    const url = (key: string) => `${PLANET}/${version}/${key}.pbf`
    const sizes = new Map<string, number>()
    await pool(SIZES_AT_ONCE, async (key) => {
      const response = await retry(
        controller.signal,
        () => reserve(0),
        () => send(url(key), 'HEAD'),
      )
      const size = empty(response) ? 0 : lengthOf(response)
      reserve(size)
      sizes.set(key, size)
      sized?.(sizes.size)
    })

    // The first pass reserves each initial body. Charge each repeat before it starts.
    let transferred = 0,
      storageBytes = 0,
      completed = 0
    await pool(TILES_AT_ONCE, async (key) => {
      const size = sizes.get(key)!
      const data =
        size === 0
          ? new ArrayBuffer(0)
          : await retry(
              controller.signal,
              () => reserve(size),
              async () => {
                const response = await send(url(key))
                if (empty(response)) {
                  void response.body?.cancel().catch(() => {})
                  return new ArrayBuffer(0)
                }
                if (lengthOf(response) !== size) {
                  void response.body?.cancel().catch(() => {})
                  throw new Error('The tile size changed.')
                }
                const bytes = await response.arrayBuffer().catch(networkFailure)
                if (!bytes.byteLength) throw new Error('The tile size changed.')
                return bytes
              },
            )
      controller.signal.throwIfAborted()
      await write(key, data)
      storageBytes += data.byteLength
      if (data.byteLength) transferred += size
      progress?.(++completed, tiles.length, transferred)
    })
    return {
      version,
      downloadBytes,
      metadataBytes,
      storageBytes,
    }
  } catch (error) {
    controller.abort()
    throw error
  } finally {
    signal?.removeEventListener('abort', abort)
  }
}
