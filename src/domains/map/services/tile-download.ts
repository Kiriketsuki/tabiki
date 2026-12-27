import { MAX_TILES } from './saved-area'

const PLANET = 'https://tiles.openfreemap.org/planet'
export const MAX_BYTES = 50_000_000
const METADATA_LIMIT = 65_536
export interface DownloadOptions {
  signal?: AbortSignal
  progress?: (completed: number, total: number) => void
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
  if (
    !raw ||
    !/^\d+$/.test(raw) ||
    !Number.isSafeInteger(Number(raw)) ||
    Number(raw) <= 0
  )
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
    const { value, done } = await reader.read()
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

export async function downloadTiles(
  keys: readonly string[],
  write: (key: string, data: ArrayBuffer) => Promise<void>,
  { signal, progress, request = fetch }: DownloadOptions = {},
) {
  const tiles = [...keys]
  if (tiles.length > MAX_TILES)
    throw new Error('Choose a smaller area of up to 3,000 tiles.')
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
    })
    if (response.status !== 200)
      throw new Error('The map provider could not send the map.')
    return response
  }

  async function pool(task: (key: string) => Promise<void>) {
    let index = 0
    async function worker() {
      try {
        while (index < tiles.length && !controller.signal.aborted)
          await task(tiles[index++])
      } catch (error) {
        controller.abort(error)
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
    controller.signal.throwIfAborted()
  }

  try {
    const { version, reserved, metadataBytes } = await source(
      await send(PLANET),
    )
    const url = (key: string) => `${PLANET}/${version}/${key}.pbf`
    const sizes = new Map<string, number>()
    let tileBytes = 0
    await pool(async (key) => {
      const size = lengthOf(await send(url(key), 'HEAD'))
      tileBytes += size
      if (tileBytes + reserved > MAX_BYTES)
        throw new Error('Choose a smaller area under 50 MB.')
      sizes.set(key, size)
    })

    // The first pass reserves every body. Do not retry a failed request.
    let storageBytes = 0,
      completed = 0
    await pool(async (key) => {
      const response = await send(url(key))
      if (lengthOf(response) !== sizes.get(key)) {
        void response.body?.cancel().catch(() => {})
        throw new Error('The tile size changed.')
      }
      const data = await response.arrayBuffer()
      controller.signal.throwIfAborted()
      if (!data.byteLength) throw new Error('The provider sent an empty tile.')
      await write(key, data)
      storageBytes += data.byteLength
      progress?.(++completed, tiles.length)
    })
    return {
      version,
      downloadBytes: tileBytes + reserved,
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
