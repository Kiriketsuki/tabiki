import { readFileSync } from 'node:fs'

/**
 * A package can ship code that it built before npm installed our copy.
 * The lock files for MapLibre 5.22.0, 5.24.2 and their shared style spec:
 * https://github.com/maplibre/maplibre-gl-js/blob/48caed8321a8e90b4579f37a08219df2c4e590ae/package-lock.json
 * https://github.com/maplibre/maplibre-gl-js/blob/0d9cab71d7212212fc4ac72dc4419293b9f0fc72/package-lock.json
 * https://github.com/maplibre/maplibre-style-spec/blob/6068119203c6f111739574f84ee6788ff541a9a3/package-lock.json
 */
const shared = {
  '@mapbox/point-geometry': '1.1.0',
  '@mapbox/unitbezier': '0.0.1',
  '@mapbox/vector-tile': '2.0.4',
  '@mapbox/whoots-js': '3.1.0',
  '@maplibre/maplibre-gl-style-spec': '24.8.1',
  '@maplibre/mlt': '1.1.8',
  '@maplibre/vt-pbf': '4.3.0',
  earcut: '3.0.2',
  'gl-matrix': '3.4.4',
  'json-stringify-pretty-compact': '4.0.0',
  kdbush: '4.0.2',
  'murmurhash-js': '1.0.0',
  pbf: '4.0.1',
  potpack: '2.1.0',
  quickselect: '3.0.0',
  tinyqueue: '3.0.0',
  tslib: '2.8.1',
}

const releases: Record<string, Record<string, string>> = {
  '5.22.0': {
    ...shared,
    '@mapbox/tiny-sdf': '2.0.7',
    '@maplibre/geojson-vt': '6.0.4',
  },
  '5.24.2': {
    ...shared,
    '@mapbox/tiny-sdf': '2.1.0',
    '@maplibre/geojson-vt': '6.1.0',
  },
}

/** The source maps list the files that went into the two published bundles. */
export function mapParts(version: string) {
  const insideMap = releases[version]
  if (!insideMap)
    throw new Error('Check the lock files of the new MapLibre release.')
  const names = new Set<string>()
  for (const file of [
    'maplibre-gl/dist/maplibre-gl.js.map',
    '@maplibre/maplibre-gl-style-spec/dist/index.mjs.map',
  ]) {
    const map = JSON.parse(readFileSync(`node_modules/${file}`, 'utf8')) as {
      sources: string[]
    }
    for (const path of map.sources) {
      const name = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(path)?.[1]
      if (name) names.add(name)
    }
  }
  if (names.size !== Object.keys(insideMap).length)
    throw new Error('Check the packages in the MapLibre source maps.')
  return [...names].map((name) => {
    if (!insideMap[name]) throw new Error(`Check the version of ${name}.`)
    return { name, version: insideMap[name] }
  })
}

/** These notices come from the release tags because the app lacks a separate file. */
export const separateTerms: Record<string, string> = {
  // https://github.com/tailwindlabs/headlessui/blob/2a46945675c4b52d7b73e1ed612cf70605e2b576/LICENSE
  '@headlessui/vue@1.7.23': 'headlessui',
  // https://github.com/protomaps/PMTiles/blob/0cebcaeade40034b86facb6e7da4ec726b9053fb/LICENSE
  'pmtiles@4.4.1': 'pmtiles',
  // https://github.com/vuejs/devtools-v6/blob/df6ab6bb7791a7a525a97990de73b3ea5e9a1941/LICENSE
  '@vue/devtools-api@6.6.4': 'devtools',
}
