/**
 * Draws the app icon and writes each size of it: the web, Android and iPhone.
 * Change the drawing here, then run `npm run icons:app` and commit the files.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

// The picture test keeps its drawings away from the files in the project.
const folder = process.argv.includes('--pictures') ? '../pictures/' : '..'
const ROOT = fileURLToPath(new URL(folder, import.meta.url))
const ANDROID = 'android/app/src/main/res/drawable'
const PHONES = 'scripts/phone-icons'

/** The paper under the tickets. The test app has the night colour, so that nobody takes it for the real app. */
const REAL_APP = { ground: '#17634e', shadow: '#0e4738' }
const TEST_APP = { ground: '#142329', shadow: '#0a1418' }

/** The colours of src/styles/map-inks.ts and of the ticket. The route is clearer, for 48 pixels. */
const TICKET = '#f3e9cf'
const BACK_TICKET = '#e8d79f'
const ROUTE = '#c2452a'
const INK = '#172f36'
const WHITE = '#ffffff'

/**
 * The icon is 512 wide. The tickets fit into the round part of 410 that each phone
 * shows. The ground goes further, because Android moves and cuts it.
 */
const SIZE = 512
const BACK =
  'M147 92.8L186.7 104.2A19.6 19.6 0 0 0 224.4 115L411.3 168.6A17.7 17.7 0 0 1 423.4 190.4L387.2 316.9A17.7 17.7 0 0 1 365.3 329.1L178.4 275.5A19.6 19.6 0 0 0 140.6 264.6L101 253.3A17.7 17.7 0 0 1 88.9 231.4L125.1 104.9A17.7 17.7 0 0 1 147 92.8Z'
const FRONT =
  'M89.2 211.3L299.3 170.4A19.6 19.6 0 0 0 337.9 162.9L386.1 153.6A17.7 17.7 0 0 1 406.8 167.5L436 317.9A17.7 17.7 0 0 1 422 338.6L373.8 348A19.6 19.6 0 0 0 335.3 355.5L125.1 396.3A17.7 17.7 0 0 1 104.4 382.4L75.2 232A17.7 17.7 0 0 1 89.2 211.3Z'
const SHADOW =
  'M96.1 220.9L306.2 180.1A19.6 19.6 0 0 0 344.8 172.6L392.9 163.2A17.7 17.7 0 0 1 413.7 177.2L442.9 327.6A17.7 17.7 0 0 1 428.9 348.3L380.7 357.7A19.6 19.6 0 0 0 342.2 365.2L132 406A17.7 17.7 0 0 1 111.3 392L82.1 241.7A17.7 17.7 0 0 1 96.1 220.9Z'
const TRACK =
  'M144.7 332.5C144 266.6 190.2 257.7 212 287.4C228.5 310.2 245.1 303 250.9 281.9'
const RING =
  'M27.7 6.1C23.2 3.9 18.4 3.5 13.2 5.9C7.9 8.3 4 14.1 4.1 21.4C4.2 30.3 11.2 35.1 19.1 34.8C28.8 34.4 35.7 28.1 35 18.4C34.4 9.6 27.6 5 18.9 3.6C17 3.3 17.1 1.8 19.1 1.8C29.9 2.2 37.1 9.1 37.8 18.2C38.6 29.1 30.3 37.2 19 37.6C9.8 37.8 1.5 31.8 1.6 21.6C1.7 13.1 6.5 6.5 12.5 3.8C18.5 1.2 24.9 2.4 28.4 4.8Q29.5 6.2 27.7 6.1Z'

const START = { x: 144.7, y: 332.5 }
const NEXT_STOP = { x: 262.7, y: 249.6 }
/** The line where a person tears the ticket. */
const TEAR = [
  [325.7, 203.3],
  [329.5, 222.6],
  [333.2, 241.9],
  [337, 261.1],
  [340.7, 280.4],
  [344.4, 299.7],
  [348.2, 319],
].map(([x, y]) => ({ x, y }))
const RING_WIDTH = 40

const fill = (d, color) => ({ d, fill: color })
const line = (d, color, width) => ({ d, stroke: color, width })
const circle = ({ x, y }, r) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const dot = (place, r, color) => fill(circle(place, r), color)
const ring = (color, { x, y }, size) => ({
  ...fill(RING, color),
  at: { x: x - size / 2, y: y - size / 2 },
  scale: size / RING_WIDTH,
})

/** Two paper tickets. The way on the front one goes to the ringed next stop. */
const tickets = ({ ground, shadow }) => [
  fill('M-100 -100H612V612H-100Z', ground),
  fill(SHADOW, shadow),
  fill(BACK, BACK_TICKET),
  fill(FRONT, TICKET),
  ...TEAR.map((place) => dot(place, 4, INK)),
  line(TRACK, ROUTE, 21),
  dot(START, 24, INK),
  dot(START, 9, TICKET),
  dot(NEXT_STOP, 43, TICKET),
  dot(NEXT_STOP, 21, ROUTE),
  ring(ROUTE, NEXT_STOP, 90),
  line('M359 204.8L377.8 301.2', INK, 13),
  line('M383.1 200.1L401.9 296.5', INK, 8),
]

/** For 16 pixels: one large ticket with the next stop and the line to tear. */
const oneTicket = ({ ground }) => [
  fill('M-100 -100H612V612H-100Z', ground),
  fill(
    'M57.6 178.4L301 131.1A28 28 0 0 0 356 120.4L410.9 109.7A24 24 0 0 1 439.1 128.7L473.4 305.4A24 24 0 0 1 454.4 333.6L399.5 344.2A28 28 0 0 0 344.5 354.9L101.1 402.3A24 24 0 0 1 72.9 383.3L38.6 206.6A24 24 0 0 1 57.6 178.4Z',
    TICKET,
  ),
  dot({ x: 190, y: 268 }, 62, ROUTE),
  line('M340.7 188.6L359.8 286.8', INK, 26),
]

/** Android uses only the shape and gives it one colour, so the marks are holes. */
const SHAPE = [
  fill(
    'M100 192.8L125.1 104.9A17.7 17.7 0 0 1 147 92.8L186.7 104.2A19.6 19.6 0 0 0 224.4 115L336.2 147.1Z',
    WHITE,
  ),
  {
    ...fill(
      [
        FRONT,
        circle(START, 20),
        circle(NEXT_STOP, 34),
        ...TEAR.filter((_, index) => index % 2 === 0).map((place) =>
          circle(place, 8),
        ),
      ].join(''),
      WHITE,
    ),
    hasHoles: true,
  },
]

function svg(parts, { x, y, size }) {
  const paths = parts.map(
    ({ d, fill: color, stroke, width, at, scale, hasHoles }) => {
      const paint = stroke
        ? `fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`
        : `fill="${color}"${hasHoles ? ' fill-rule="evenodd"' : ''}`
      const move = at
        ? ` transform="translate(${at.x} ${at.y}) scale(${scale})"`
        : ''
      return `<path d="${d}" ${paint}${move}/>`
    },
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${size} ${size}">${paths.join('')}</svg>`
}

/**
 * Android shows a circle of 66 of the 108 units and can cut the rest. At this
 * width, both tickets lie inside that circle.
 */
const ANDROID_UNITS = 108
const ANDROID_WIDTH = 672

function androidVector(parts, note) {
  const scale = ANDROID_UNITS / ANDROID_WIDTH
  const move = ((ANDROID_WIDTH - SIZE) / 2) * scale
  const path = ({ d, fill: color, stroke, width, hasHoles }, pad) =>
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
            ...(hasHoles ? ['    android:fillType="evenOdd"'] : []),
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
/** A tab shows few pixels, so its icon is closer, and the smallest has one ticket. */
const CLOSE = { x: 60, y: 48, size: 398 }

const real = tickets(REAL_APP)
const test = tickets(TEST_APP)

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
  write('public/icons/icon-512x512.png', await draw(512, WHOLE, real))
  write('public/icons/icon-192x192.png', await draw(192, WHOLE, real))
  write('public/icons/apple-touch-icon.png', await draw(180, WHOLE, real))
  write(`${PHONES}/test.png`, await draw(1024, WHOLE, test))
  write(`${PHONES}/store.png`, await draw(1024, WHOLE, real))
  const small = []
  for (const size of [16, 32, 48])
    small.push({
      size,
      png:
        size === 16
          ? await draw(size, WHOLE, oneTicket(REAL_APP))
          : await draw(size, CLOSE, real),
    })
  write('public/favicon.ico', ico(small))
  write(
    `${PHONES}/test.xml`,
    androidVector(test, 'The icon of the test app.'),
  )
  write(`${PHONES}/store.xml`, androidVector(real, 'The icon of Tabiki.'))
  write(
    `${ANDROID}/ic_app_shape.xml`,
    androidVector(SHAPE, 'The app icon in one colour.'),
  )
} finally {
  await browser.close()
}
