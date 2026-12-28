import { browsers, offlineBytes } from '../numbers.ts'

// Count the response bodies of the normal offline copy. Never count the test exporter.
const sizes = browsers.map((name) => offlineBytes(`out/spans/${name}`))
console.log(
  JSON.stringify({
    name: 'offline.bytes',
    value: Math.max(...sizes),
    unit: 'bytes',
    limit: null,
  }),
)
