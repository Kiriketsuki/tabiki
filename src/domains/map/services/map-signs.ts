import type { Map as MapLibreMap } from 'maplibre-gl'
import ring from '@/assets/pen/ring.svg?raw'
import { DARK_MAP, DAY_MAP } from '@/styles/map-inks'

// The same 24-unit pictograms as the index of the day.
const symbols: Record<string, string> = {
  activity: 'M3 19L10 6L14 13L16 10L21 19Z M8 10L10 12L12 10',
  flight:
    'M11 10L4 14V16L11 14V18L8 20H16L13 18V14L20 16V14L13 10V5Q12 2 11 5Z',
  meal: 'M4 4V10Q7 14 10 10V4 M7 12V20 M18 20V4Q13 7 14 13H18',
  shopping: 'M5 9H19L20 20H4Z M9 9V6Q12 1 15 6V9',
  transport: 'M6 4H18V16H6Z M6 11H18 M9 17L6 21 M15 17L18 21',
  stay: 'M4 7V20 M4 16H20V20 M4 10H9V16 M9 11H17L20 14V16',
  rest: 'M15 4Q7 10 13 16Q16 19 20 16Q14 25 6 17Q0 8 11 4Z',
}

const loop = ring.match(/<path d="([^"]+)"/)?.[1]

function draw(id: string, night: boolean): ImageData {
  const ink = night ? DARK_MAP : DAY_MAP
  const [, kind, type] = id.split('-')
  const next = kind === 'next'
  const plain = type === 'plain'
  const road = id === 'road-number'
  const group = id === 'tabiki-stack'
  const address = id === 'tabiki-address'
  // A stop of the shown day that has no number.
  const point = id === 'tabiki-point'
  const dot = address || point || id === 'tabiki-dot'
  const width = dot ? 14 : road ? 44 : group ? 34 : next ? 68 : 48
  const height = dot ? 14 : road ? 22 : group ? 34 : next ? 44 : 28
  const canvas = document.createElement('canvas')
  canvas.width = width * 2
  canvas.height = height * 2
  // The map reads each sign at once. Without this, a Chrome with a weak graphics driver
  // gave a new canvas that still held the sign before (#548).
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.scale(2, 2)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  function disk(x: number, y: number, r: number, color: string, edge = 1.6) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = ink.bg
    ctx.lineWidth = edge
    ctx.stroke()
  }
  if (address) {
    disk(7, 7, 3, ink.pen, 1.5)
  } else if (point) {
    disk(7, 7, 4, ink.ink)
  } else if (dot) {
    disk(7, 7, 5, ink.quiet)
  } else if (road) {
    ctx.beginPath()
    ctx.roundRect(1.5, 1.5, width - 3, height - 3, 3)
    ctx.fillStyle = ink.bg
    ctx.fill()
    ctx.strokeStyle = ink.main
    ctx.lineWidth = 1.2
    ctx.stroke()
  } else if (group) {
    disk(20, 14, 11, ink.ink, 2.8)
    disk(15.5, 18.5, 12, ink.ink, 2)
  } else {
    const face = next ? ink.pen : kind === 'past' ? ink.quiet : ink.ink
    ctx.translate(next ? 22 : 14, height / 2)
    if (next) {
      disk(0, 0, 17.5, ink.bg)
      ctx.save()
      ctx.translate(-20, -20)
      const path = new Path2D(loop)
      ctx.strokeStyle = ink.bg
      ctx.lineWidth = 3.2
      ctx.stroke(path)
      ctx.fillStyle = ink.pen
      ctx.fill(path)
      ctx.restore()
      if (!plain) disk(32, 0, 11, ink.bg)
    } else if (!plain) {
      ctx.fillStyle = ink.bg
      ctx.fillRect(0, -12, 32, 24)
    }
    disk(0, 0, next ? 11.6 : 10, face)
    if (plain) return ctx.getImageData(0, 0, canvas.width, canvas.height)
    ctx.translate(next ? 32 : 21, 0)
    const scale = (next ? 22 : 20) / 24
    ctx.scale(scale, scale)
    ctx.translate(-12, -12)
    ctx.lineWidth = 1.75
    ctx.strokeStyle = face
    ctx.stroke(new Path2D(symbols[type] ?? symbols.activity))
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

/** Draw only the signs in use. No sprite or glyph downloads are needed. */
export function mapSigns(map: MapLibreMap) {
  const signs = new Set<string>()
  let night = document.documentElement.dataset.theme === 'dark'
  map.on('styleimagemissing', ({ id }) => {
    if (id !== 'road-number' && !id.startsWith('tabiki-')) return
    if (map.hasImage(id)) return
    signs.add(id)
    map.addImage(id, draw(id, night), { pixelRatio: 2 })
  })
  return (dark: boolean) => {
    if (night === dark) return
    night = dark
    for (const id of signs)
      if (map.hasImage(id)) map.updateImage(id, draw(id, night))
  }
}
