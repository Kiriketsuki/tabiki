/**
 * Draws the app icon and writes each size of it: the web, Android and iPhone.
 * Change the drawing here, then run `npm run icons:app` and commit the files.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ANDROID = 'android/app/src/main/res/drawable'
const IPHONE = 'ios/App/App/Assets.xcassets/AppIcon.appiconset'

/**
 * The one choice: 'day', 'night' or 'folded' for the icon of Tabiki. The test
 * app gets another drawing, so that nobody takes it for the real app.
 */
const REAL_APP = 'day'
const TEST_APP = { day: 'night', night: 'day', folded: 'foldedOnPaper' }[
  REAL_APP
]

/** The colours of src/styles/map-inks.ts. The route and the road edge are clearer, for 48 pixels. */
const DAY = {
  paper: '#f8f3e4',
  water: '#a8d4df',
  coast: '#5c919c',
  park: '#c7dcb5',
  road: '#efd073',
  roadEdge: '#b79a55',
  route: '#c2452a',
  ink: '#172f36',
}
const NIGHT = {
  paper: '#263b40',
  water: '#0b2637',
  coast: '#548796',
  park: '#1c4b40',
  road: '#e4b76b',
  roadEdge: '#152a2f',
  route: '#ff986f',
  ink: '#f6eedb',
}
const NIGHT_GROUND = '#142329'
const FOLD_SHADE = '#e4dac0'
const FOLD_SHADE_WATER = '#93c2ce'

/** The icon is 512 wide. The ground goes further, because Android moves and cuts it. */
const SIZE = 512
const ROADS = [
  'M-100 150H-10C120 150 180 214 300 214C392 214 440 180 522 176L612 172',
  'M386 612L372 522C356 420 402 330 384 250C368 180 300 110 306 -10V-100',
]
const TRACK =
  'M124 294C156 236 216 262 242 306C270 354 332 350 346 286C354 250 344 214 338 196'
const RING =
  'M27.7 6.1C23.2 3.9 18.4 3.5 13.2 5.9C7.9 8.3 4 14.1 4.1 21.4C4.2 30.3 11.2 35.1 19.1 34.8C28.8 34.4 35.7 28.1 35 18.4C34.4 9.6 27.6 5 18.9 3.6C17 3.3 17.1 1.8 19.1 1.8C29.9 2.2 37.1 9.1 37.8 18.2C38.6 29.1 30.3 37.2 19 37.6C9.8 37.8 1.5 31.8 1.6 21.6C1.7 13.1 6.5 6.5 12.5 3.8C18.5 1.2 24.9 2.4 28.4 4.8Q29.5 6.2 27.7 6.1Z'

const START = { x: 124, y: 294 }
const NEXT_STOP = { x: 334, y: 176 }
const RING_WIDTH = 40

const fill = (d, color) => ({ d, fill: color })
const line = (d, color, width) => ({ d, stroke: color, width })
const dot = ({ x, y }, r, color) =>
  fill(
    `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`,
    color,
  )
const ring = (color, { x, y } = NEXT_STOP, size = 150) => ({
  ...fill(RING, color),
  at: { x: x - size / 2, y: y - size / 2 },
  scale: size / RING_WIDTH,
})

const ground = (color) => fill('M-100 -100H612V612H-100Z', color)
const way = (c) => [
  line(TRACK, c.paper, 38),
  line(TRACK, c.route, 24),
  dot(START, 28, c.ink),
  dot(START, 12, c.paper),
  dot(NEXT_STOP, 66, c.paper),
  dot(NEXT_STOP, 34, c.route),
  ring(c.route),
]

/** A piece of the map with a road, the route and the ring around the next stop. */
function roadMap(c) {
  const coast =
    'M-100 316H0C60 316 96 352 154 376C214 400 236 440 250 512L262 612'
  return {
    whole: [
      ground(c.paper),
      fill(`${coast}H-100Z`, c.water),
      line(coast, c.coast, 4),
      fill(
        'M330 -100V0C340 60 392 96 452 92C480 90 500 80 512 74L612 20V-100Z',
        c.park,
      ),
      ...ROADS.map((d) => line(d, c.roadEdge, 26)),
      ...ROADS.map((d) => line(d, c.road, 18)),
      ...way(c),
    ],
    small: [ground(c.paper), ...way(c)],
  }
}

/** A paper map with two folds. */
function foldedMap(under, sheet) {
  const start = { x: 134, y: 266 }
  const next = { x: 360, y: 200 }
  const parts = [
    ground(under),
    fill('M88 172L200 132V356L88 396Z', sheet),
    fill('M200 132L312 172V396L200 356Z', FOLD_SHADE),
    fill('M312 172L424 132V356L312 396Z', sheet),
    fill('M88 316C126 304 158 326 200 322V356L88 396Z', DAY.water),
    fill('M200 322C240 320 264 354 312 360V396L200 356Z', FOLD_SHADE_WATER),
    line(
      'M134 264C166 214 196 226 226 264C254 302 296 302 322 262C336 240 346 226 358 212',
      DAY.route,
      21,
    ),
    dot(start, 24, DAY.ink),
    dot(start, 10, DAY.paper),
    dot(next, 27, DAY.route),
    ring(DAY.route, next, 116),
  ]
  return { whole: parts, small: parts }
}

const DRAWINGS = {
  day: roadMap(DAY),
  night: roadMap(NIGHT),
  folded: foldedMap(NIGHT_GROUND, DAY.paper),
  foldedOnPaper: foldedMap(DAY.paper, '#ffffff'),
}
const real = DRAWINGS[REAL_APP]
const test = DRAWINGS[TEST_APP]

/** Android uses only the shape and gives it one colour, so this one has no map. */
const SHAPE = [
  line(
    'M160 262C192 246 222 272 242 306C270 354 332 350 346 286C349 273 349 263 348 255',
    '#ffffff',
    24,
  ),
  dot(START, 30, '#ffffff'),
  dot(NEXT_STOP, 34, '#ffffff'),
  ring('#ffffff'),
]

function svg(parts, { x, y, size }) {
  const paths = parts.map(({ d, fill: color, stroke, width, at, scale }) => {
    const paint = stroke
      ? `fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`
      : `fill="${color}"`
    const move = at
      ? ` transform="translate(${at.x} ${at.y}) scale(${scale})"`
      : ''
    return `<path d="${d}" ${paint}${move}/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${size} ${size}">${paths.join('')}</svg>`
}

/**
 * Android shows a circle of 66 of the 108 units and can cut the rest. At this
 * scale, the ring and the start of the route lie inside that circle.
 */
const ANDROID_UNITS = 108
const ANDROID_WIDTH = 608

function androidVector(parts, note) {
  const scale = ANDROID_UNITS / ANDROID_WIDTH
  const move = ((ANDROID_WIDTH - SIZE) / 2) * scale
  const path = ({ d, fill: color, stroke, width }, pad) =>
    [
      '<path',
      ...(stroke
        ? [
            `    android:pathData="${d}"`,
            `    android:strokeColor="${stroke}"`,
            `    android:strokeLineCap="round"`,
            `    android:strokeLineJoin="round"`,
            `    android:strokeWidth="${width}" />`,
          ]
        : [
            `    android:fillColor="${color}"`,
            `    android:pathData="${d}" />`,
          ]),
    ]
      .map((text) => pad + text)
      .join('\n')
  const body = parts.map((part) =>
    part.at
      ? `        <group
            android:scaleX="${part.scale}"
            android:scaleY="${part.scale}"
            android:translateX="${part.at.x}"
            android:translateY="${part.at.y}">
${path(part, ' '.repeat(12))}
        </group>`
      : path(part, ' '.repeat(8)),
  )
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- ${note} scripts/app-icon.mjs writes this file. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${ANDROID_UNITS}dp"
    android:height="${ANDROID_UNITS}dp"
    android:viewportWidth="${ANDROID_UNITS}"
    android:viewportHeight="${ANDROID_UNITS}">
    <group
        android:scaleX="${scale.toFixed(4)}"
        android:scaleY="${scale.toFixed(4)}"
        android:translateX="${move.toFixed(3)}"
        android:translateY="${move.toFixed(3)}">
${body.join('\n')}
    </group>
</vector>
`
}

/** An ICO file is a list of PNG files. */
function ico(pictures) {
  const head = Buffer.alloc(6 + 16 * pictures.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pictures.length, 4)
  let offset = head.length
  pictures.forEach(({ size, png }, index) => {
    const at = 6 + 16 * index
    head.writeUInt8(size, at)
    head.writeUInt8(size, at + 1)
    head.writeUInt16LE(1, at + 4)
    head.writeUInt16LE(32, at + 6)
    head.writeUInt32LE(png.length, at + 8)
    head.writeUInt32LE(offset, at + 12)
    offset += png.length
  })
  return Buffer.concat([head, ...pictures.map(({ png }) => png)])
}

const WHOLE = { x: 0, y: 0, size: SIZE }
/** A tab shows few pixels, so its icon is closer, and the smallest has no roads. */
const CLOSE = { x: 76, y: 36, size: 350 }

const browser = await chromium.launch()
const page = await browser.newPage()

async function draw(size, view, parts) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg(parts, view)}`,
  )
  return page.screenshot({ type: 'png' })
}

function write(path, content) {
  const file = join(ROOT, path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, content)
  console.log(`${path}  ${content.length} bytes`)
}

try {
  write('public/icons/icon-512x512.png', await draw(512, WHOLE, real.whole))
  write('public/icons/icon-192x192.png', await draw(192, WHOLE, real.whole))
  write('public/icons/apple-touch-icon.png', await draw(180, WHOLE, real.whole))
  // Both phone apps are "Tabiki Test" now, see capacitor.config.ts.
  write(`${IPHONE}/AppIcon-512@2x.png`, await draw(1024, WHOLE, test.whole))
  const small = []
  for (const size of [16, 32, 48])
    small.push({
      size,
      png: await draw(size, CLOSE, size === 16 ? real.small : real.whole),
    })
  write('public/favicon.ico', ico(small))
  write(
    `${ANDROID}/ic_app.xml`,
    androidVector(test.whole, 'The icon of the test app.'),
  )
  write(
    `${ANDROID}/ic_app_shape.xml`,
    androidVector(SHAPE, 'The app icon in one colour.'),
  )
} finally {
  await browser.close()
}
