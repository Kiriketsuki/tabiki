<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { missingInk, openTicket } from '../services/pdf-ticket'
import { VIEWER_NEEDS_SIGNAL, ViewerMissingError } from '../services/pdf-viewer'
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from 'pdfjs-dist'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'

const props = defineProps<{ file: Blob }>()
const container = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const pdf = shallowRef<PDFDocumentProxy>()
const page = ref(1)
const width = ref(0)
const zoom = ref(1)
const resolution = ref(1)
const error = ref('')
const missing = ref(false)
const blank = ref(false)
const busy = ref(true)
let task: PDFDocumentLoadingTask | undefined
let closed = false
const resize = new ResizeObserver(() => {
  width.value = container.value?.clientWidth ?? 0
})

function failed(reason: unknown) {
  busy.value = false
  if (reason instanceof ViewerMissingError) {
    error.value = `${VIEWER_NEEDS_SIGNAL} You can download it now.`
    window.addEventListener('online', openAgain, { once: true })
    return
  }
  error.value =
    reason instanceof Error && reason.name === 'PasswordException'
      ? 'This PDF needs a password. Download it to open it in a PDF reader.'
      : 'Tabiki could not open this PDF. Download it to try another reader.'
}

async function open(): Promise<void> {
  error.value = ''
  busy.value = true
  try {
    const data = await props.file.arrayBuffer()
    if (closed) return
    task = await openTicket(data, () => {
      missing.value = true
    })
    if (closed) {
      void task.destroy()
      return
    }
    pdf.value = await task.promise
  } catch (reason) {
    if (!closed) failed(reason)
  }
}

const openAgain = () => void open()

onMounted(() => {
  resize.observe(container.value!)
  void open()
})

onBeforeUnmount(() => {
  closed = true
  window.removeEventListener('online', openAgain)
  resize.disconnect()
  void task?.destroy()
})

watch(
  [pdf, page, width, resolution],
  async ([doc, number, size, scale], _, onCleanup) => {
    const target = canvas.value
    if (!doc || !size || !target) return
    let render: RenderTask | undefined
    let cancelled = false
    onCleanup(() => {
      cancelled = true
      render?.cancel()
    })
    blank.value = false
    busy.value = true
    try {
      const source = await doc.getPage(number)
      if (cancelled) return
      const base = source.getViewport({ scale: 1 })
      // Keep one canvas below 16 MB, even at maximum zoom on a high density phone.
      const ratio = Math.min(
        (size * scale * window.devicePixelRatio) / base.width,
        Math.sqrt(4_000_000 / (base.width * base.height)),
        4096 / Math.max(base.width, base.height),
      )
      const viewport = source.getViewport({ scale: ratio })
      target.width = Math.floor(viewport.width)
      target.height = Math.floor(viewport.height)
      render = source.render({ canvas: target, viewport })
      await render.promise
      if (cancelled) return
      const invisible = await missingInk(target, source)
      if (!cancelled) {
        blank.value = invisible
        source.cleanup()
        busy.value = false
      }
    } catch (reason) {
      if (!cancelled) failed(reason)
    }
  },
)

function turn(delta: number) {
  page.value += delta
  zoom.value = resolution.value = 1
  container.value?.scrollTo(0, 0)
}

// Resize the existing bitmap during the gesture. Render once at the new scale on release.
function magnify(value: number, x: number, y: number) {
  const view = container.value!
  const scale = Math.max(1, Math.min(value, 4))
  const factor = scale / zoom.value
  zoom.value = scale
  canvas.value!.style.width = width.value * scale + 'px'
  view.scrollLeft = (view.scrollLeft + x) * factor - x
  view.scrollTop = (view.scrollTop + y) * factor - y
}

function step(delta: number) {
  const view = container.value!
  magnify(zoom.value + delta, view.clientWidth / 2, view.clientHeight / 2)
  resolution.value = zoom.value
}

let start = 0
function distance(a: Touch, b: Touch) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
}
function begin(event: TouchEvent) {
  if (event.touches.length !== 2) return
  start = distance(event.touches[0], event.touches[1]) / zoom.value
}
function pinch(event: TouchEvent) {
  if (!start || event.touches.length !== 2) return
  event.preventDefault()
  const [a, b] = event.touches
  const rect = container.value!.getBoundingClientRect()
  magnify(
    distance(a, b) / start,
    (a.clientX + b.clientX) / 2 - rect.left,
    (a.clientY + b.clientY) / 2 - rect.top,
  )
}
function end() {
  start = 0
  resolution.value = zoom.value
}
</script>
<template>
  <p v-if="missing || blank" role="alert" class="note">
    Some text of this file may be missing. Download it to see all.
  </p>
  <p v-else-if="error" role="alert" class="note">{{ error }}</p>
  <div
    v-show="!error"
    ref="container"
    class="ground"
    @touchstart="begin"
    @touchmove="pinch"
    @touchend="end"
    @touchcancel="end"
  >
    <p v-if="busy" role="status" class="busy">Opening page {{ page }}…</p>
    <canvas
      ref="canvas"
      class="page"
      :style="{ width: width * zoom + 'px' }"
      :aria-label="`Page ${page}`"
    />
  </div>
  <div v-if="pdf && !error" class="controls">
    <PaperButton
      class="control"
      aria-label="Previous page"
      :disabled="page === 1"
      @click="turn(-1)"
    >
      <FieldIcon name="back" />
    </PaperButton>
    <span aria-live="polite">{{ page }} of {{ pdf.numPages }}</span>
    <PaperButton
      class="control"
      aria-label="Next page"
      :disabled="page === pdf.numPages"
      @click="turn(1)"
    >
      <FieldIcon name="next" />
    </PaperButton>
    <PaperButton
      class="control"
      aria-label="Zoom out"
      :disabled="zoom <= 1"
      @click="step(-0.5)"
    >
      <FieldIcon name="minus" />
    </PaperButton>
    <PaperButton
      class="control"
      aria-label="Zoom in"
      :disabled="zoom >= 4"
      @click="step(0.5)"
    >
      <FieldIcon name="add" />
    </PaperButton>
  </div>
</template>

<style scoped>
.note {
  padding: var(--paper-margin);
}

.ground {
  position: relative;
  flex: 1;
  min-block-size: 0;
  overflow: auto;
  overscroll-behavior: contain;
  touch-action: pan-x pan-y;
}

.busy {
  position: absolute;
  inset-block-start: var(--paper-gap);
  inset-inline-start: var(--paper-gap);
  border: var(--paper-line);
  padding: var(--paper-unit) var(--paper-gap);
  background: var(--paper-bg);
}

.page {
  display: block;
  max-width: none;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--paper-gap);
  padding-block: var(--paper-unit);
}

.control {
  inline-size: var(--paper-hit);
  block-size: var(--paper-hit);
  padding: 0;
}

.control :deep(svg) {
  max-inline-size: 100%;
  max-block-size: 100%;
}

.control:disabled {
  color: var(--paper-quiet);
  border-color: var(--paper-rule);
}
</style>
