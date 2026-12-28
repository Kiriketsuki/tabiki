import { ok } from 'node:assert/strict'
import { appendFileSync } from 'node:fs'
import type { RequestListener } from 'node:http'
import type { Step } from '../../src/shared/measure'

const names: readonly Step[] = [
  'start',
  'database.open',
  'import',
  'save',
  'map.ready',
  'flight.ready',
  'page.missing',
]

function field(value: unknown, key: string): unknown {
  ok(value && typeof value === 'object')
  return (value as Record<string, unknown>)[key]
}

function list(value: unknown, key: string): unknown[] {
  const entries = field(value, key)
  ok(Array.isArray(entries) && entries.length)
  return entries
}

function text(span: unknown, key: string, pattern: RegExp): string {
  const value = field(span, key)
  ok(typeof value === 'string' && pattern.test(value))
  return value
}

/** Never keep the request body, resource, attributes, error message or events. */
export function readSpans(data: unknown, traceId: string) {
  return list(data, 'resourceSpans')
    .flatMap((resource) => list(resource, 'scopeSpans'))
    .flatMap((scope) => list(scope, 'spans'))
    .map((span) => {
      ok(text(span, 'traceId', /^[a-f0-9]{32}$/) === traceId)
      const name = names.find((step) => step === field(span, 'name'))
      ok(name)
      const start = BigInt(text(span, 'startTimeUnixNano', /^\d{1,20}$/))
      const end = BigInt(text(span, 'endTimeUnixNano', /^\d{1,20}$/))
      ok(end >= start)
      return {
        traceId,
        spanId: text(span, 'spanId', /^[a-f0-9]{16}$/),
        parentSpanId: text(span, 'parentSpanId', /^[a-f0-9]{16}$/),
        name,
        ms: Number(end - start) / 1e6,
        error: field(field(span, 'status'), 'code') === 2,
      }
    })
}

export type Sample = ReturnType<typeof readSpans>[number]

export function receiver(
  origin: string,
  id: string,
  parent: string,
  file: string,
): RequestListener {
  return (request, response) => {
    if (
      request.method !== 'POST' ||
      request.headers.origin !== origin ||
      request.headers.host !== new URL(origin).host
    ) {
      response.writeHead(403).end()
      return
    }
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (part: string) => {
      body += part
      if (body.length > 64 * 1024) request.destroy()
    })
    request.on('end', () => {
      try {
        const spans = readSpans(JSON.parse(body), id)
        ok(spans.every((span) => span.parentSpanId === parent))
        appendFileSync(
          file,
          spans.map((span) => JSON.stringify(span) + '\n').join(''),
        )
        response
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end('{}')
      } catch {
        response.writeHead(400).end()
      }
    })
  }
}
