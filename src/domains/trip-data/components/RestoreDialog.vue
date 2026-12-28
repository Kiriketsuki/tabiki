<script setup lang="ts">
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/vue'
import { onMounted, onUnmounted, ref, shallowReactive } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type {
  ComparisonLine,
  RestoreQuestion,
} from '../services/backup-comparison'

defineProps<{ question: RestoreQuestion }>()
const emit = defineEmits<{ answer: [replace: boolean] }>()
const keep = ref<HTMLButtonElement>()
const ready = ref(false)
let frame: number
let timer: number

// Each question mounts a fresh dialog. Give it a paint before timing the guard.
onMounted(() => {
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        ready.value = true
      }, 700)
    })
  })
})
onUnmounted(() => {
  cancelAnimationFrame(frame)
  window.clearTimeout(timer)
})

function answer(replace: boolean) {
  if (!ready.value) {
    keep.value?.focus({ preventScroll: true })
    return
  }
  emit('answer', replace)
}

const expanded = shallowReactive(new Set<ComparisonLine>())
const limit = 3
function toggle(line: ComparisonLine) {
  if (expanded.has(line)) expanded.delete(line)
  else expanded.add(line)
}
</script>

<template>
  <Dialog
    :open="true"
    :initial-focus="keep"
    class="restore-dialog"
    @close="answer(false)"
  >
    <div class="restore-dialog__backdrop" aria-hidden="true" />
    <DialogPanel class="restore-dialog__panel">
      <header>
        <DialogTitle>Replace this trip?</DialogTitle>
        <span v-if="question.total > 1">
          {{ question.position }} of {{ question.total }}
        </span>
      </header>

      <div
        class="restore-dialog__body"
        tabindex="0"
        role="region"
        aria-label="Backup comparison"
      >
        <p
          v-if="question.isRepeat"
          class="restore-dialog__repeat"
          role="status"
        >
          Another window changed this trip. Tabiki replaced nothing yet. Look at
          the differences again.
        </p>
        <dl>
          <dt>On this device</dt>
          <dd>
            <bdi>{{ question.device }}</bdi>
          </dd>
          <dt>In the backup</dt>
          <dd>
            <bdi>{{ question.backup }}</bdi>
          </dd>
        </dl>

        <section v-for="section in question.sections" :key="section.heading">
          <h3>{{ section.heading }}</h3>
          <component
            :is="line.names.length > limit ? 'button' : 'p'"
            v-for="line in section.lines"
            :key="line.label"
            class="restore-dialog__line"
            :aria-expanded="
              line.names.length > limit ? expanded.has(line) : undefined
            "
            @click="line.names.length > limit && toggle(line)"
          >
            <strong>{{ line.label }}</strong>
            <span>
              <bdi>{{
                (expanded.has(line)
                  ? line.names
                  : line.names.slice(0, limit)
                ).join(', ')
              }}</bdi>
              <span
                v-if="line.names.length > limit"
                class="restore-dialog__more"
              >
                {{
                  expanded.has(line)
                    ? ' Show fewer'
                    : ' and ' + (line.names.length - limit) + ' more'
                }}
                <FieldIcon name="down" />
              </span>
            </span>
          </component>
        </section>
      </div>

      <footer @mousedown="!ready && $event.preventDefault()">
        <button
          ref="keep"
          type="button"
          class="paper-button"
          data-kind="primary"
          :aria-disabled="!ready"
          @click="answer(false)"
        >
          Keep my trip
        </button>
        <button
          type="button"
          class="paper-button restore-dialog__replace"
          :aria-disabled="!ready"
          :tabindex="ready ? 0 : -1"
          @click="answer(true)"
        >
          Replace with the backup
        </button>
      </footer>
    </DialogPanel>
  </Dialog>
</template>

<style>
/* Headless UI mounts the panel in a portal outside Settings. */
.restore-dialog {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  padding: calc(var(--paper-margin) + env(safe-area-inset-top))
    var(--paper-margin) calc(var(--paper-margin) + var(--safe-bottom));
}

.restore-dialog__backdrop {
  position: absolute;
  inset: 0;
  background: var(--color-scrim);
}

.restore-dialog__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  margin: auto;
  inline-size: min(100%, calc(12 * var(--paper-hit)));
  max-block-size: 100%;
  border: var(--paper-line);
  background: var(--paper-bg);
  color: var(--paper-ink);
  font: var(--paper-text);
  overflow-wrap: anywhere;
}

.restore-dialog :is(header, footer) {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: var(--paper-gap);
  align-items: center;
  justify-content: space-between;
  padding: var(--paper-gap) var(--paper-margin);
}

.restore-dialog :is(h2, h3, strong, dd) {
  font-weight: 700;
}

.restore-dialog :is(header span, dt) {
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.restore-dialog__repeat {
  color: var(--paper-pen);
}

.restore-dialog__body {
  display: grid;
  gap: var(--paper-margin);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--paper-gap) var(--paper-margin);
}

.restore-dialog section {
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
}

.restore-dialog__line {
  display: block;
  inline-size: 100%;
  padding-block: var(--paper-gap);
  color: inherit;
  font: inherit;
  text-align: start;
}

.restore-dialog__line + .restore-dialog__line {
  border-block-start: var(--paper-line);
}

.restore-dialog__line strong {
  display: block;
}

.restore-dialog button {
  min-block-size: var(--paper-hit);
  cursor: pointer;
}

.restore-dialog__more {
  white-space: nowrap;
  text-decoration: underline;
}

.restore-dialog [aria-expanded='true'] svg {
  transform: rotate(180deg);
}

.restore-dialog footer button {
  flex: 1 0 auto;
}

.restore-dialog footer .restore-dialog__replace {
  color: var(--paper-pen);
}

.restore-dialog footer button[aria-disabled='true'] {
  cursor: default;
  background: var(--paper-panel);
  color: var(--paper-quiet);
}

.restore-dialog :focus-visible {
  outline: var(--paper-focus);
  outline-offset: calc(var(--paper-unit) / 2);
}

.restore-dialog .restore-dialog__body:focus-visible {
  outline-offset: calc(-1 * var(--paper-unit));
}
</style>
