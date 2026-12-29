import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const get = (path: string) =>
  fetch('http://127.0.0.1:5000' + path, { redirect: 'error' })

for (const file of ['assetlinks.json', 'apple-app-site-association']) {
  const path = '/.well-known/' + file
  const answer = await get(path)
  assert.equal(answer.status, 200)
  assert.match(answer.headers.get('content-type') ?? '', /^application\/json\b/)
  assert.equal(await answer.text(), readFileSync('dist' + path, 'utf8'))
}
const cover = readFileSync('dist/index.html', 'utf8')
for (const page of ['/s', '/s/', '/trips/example']) {
  const answer = await get(page)
  assert.equal(answer.status, 200)
  assert.equal(await answer.text(), cover)
}
for (const missing of ['/.well-known/missing', '/assets/missing.js']) {
  assert.equal((await get(missing)).status, 404)
}
console.log('Both files have JSON. The web page still opens at /s.')
