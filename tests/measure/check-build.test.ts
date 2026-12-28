import { test } from 'node:test'
import { checkBuild } from './check-build.ts'

void test('the whole normal build excludes traces, including lazy chunks and the worker', () => {
  checkBuild('dist', false)
})

void test('the same check can find the exporter in the test build', () => {
  checkBuild('out/measure', true)
})
