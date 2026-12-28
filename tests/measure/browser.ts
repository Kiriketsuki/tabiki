import { ROOT_CONTEXT, SpanStatusCode, trace } from '@opentelemetry/api'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import type { Step } from '../../src/shared/measure'
import type { ISqliteAdapter } from '../../src/shared/db/SqliteAdapter'

export type FinishedSpan = { name: Step; spanId: string }
export type TracePage = typeof window & { finishedSpans: FinishedSpan[] }

function localTracer() {
  if (location.hostname !== '127.0.0.1' || location.protocol !== 'http:') return
  const { traceparent } = window as Window & { traceparent?: string }
  const ids = /^00-([a-f0-9]{32})-([a-f0-9]{16})-01$/.exec(traceparent ?? '')
  if (!ids) return
  const parent = trace.setSpanContext(ROOT_CONTEXT, {
    traceId: ids[1],
    spanId: ids[2],
    traceFlags: 1,
    isRemote: true,
  })
  const exporter = new OTLPTraceExporter({
    url: location.origin + '/v1/traces',
    // Allow the whole sample (38 spans) to finish before any response arrives.
    concurrencyLimit: 64,
  })
  const provider = new TracerProvider({
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  })
  const tracer = provider.getTracer('tabiki-test')
  const finishedSpans: FinishedSpan[] = []
  Object.assign(window, { finishedSpans })
  return (step: Step) => {
    const options =
      step === 'start' ? { startTime: performance.timeOrigin } : {}
    const span = tracer.startSpan(step, options, parent)
    return (failed = false) => {
      if (failed) span.setStatus({ code: SpanStatusCode.ERROR })
      span.end()
      finishedSpans.push({ name: step, spanId: span.spanContext().spanId })
    }
  }
}

export const measure = localTracer()

/** Observe the original promise. Never send SQL, values or error details to the tracer. */
export function traceWrites(db: ISqliteAdapter) {
  if (!measure) return
  const execute = db.execute.bind(db)
  const batch = db.executeBatch.bind(db)
  function save<T>(task: Promise<T>) {
    const saved = measure?.('save')
    void task.then(
      () => saved?.(),
      () => saved?.(true),
    )
    return task
  }
  db.execute = (sql, params) => {
    const task = execute(sql, params)
    if (/^\s*(INSERT|REPLACE|UPDATE|DELETE)\b/i.test(sql)) return save(task)
    return task
  }
  db.executeBatch = (...args) => save(batch(...args))
}
