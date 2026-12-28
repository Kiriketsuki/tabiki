import { deepEqual, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { readSpans } from './receiver.ts'

const traceId = 'a'.repeat(32)
const span = {
  traceId,
  spanId: 'b'.repeat(16),
  parentSpanId: 'c'.repeat(16),
  name: 'save',
  startTimeUnixNano: '1710000000000000000',
  endTimeUnixNano: '1710000000001234567',
  status: { code: 2, message: 'private' },
  attributes: [{ key: 'private' }],
  events: [{ name: 'private' }],
}

function data(...spans: unknown[]) {
  return { resourceSpans: [{ scopeSpans: [{ spans }] }] }
}

void test('the receiver keeps only fixed fields and computes time before rounding', () => {
  deepEqual(readSpans(data(span), traceId), [
    {
      traceId,
      spanId: span.spanId,
      parentSpanId: span.parentSpanId,
      name: 'save',
      ms: 1.234567,
      error: true,
    },
  ])
})

void test('the receiver refuses a whole batch if one span has an unknown name or parent', () => {
  for (const bad of [
    { name: 'save/private' },
    { traceId: 'd'.repeat(32) },
    { spanId: 'private' },
    { parentSpanId: 'private' },
    { endTimeUnixNano: '0' },
    { startTimeUnixNano: 'private' },
  ]) {
    throws(() => readSpans(data(span, { ...span, ...bad }), traceId))
  }
})
