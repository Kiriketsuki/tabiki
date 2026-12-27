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
        <DialogTitle>
          {{
            question.kind === 'trip'
              ? 'Replace this trip?'
              : 'Update exchange rates?'
          }}
        </DialogTitle>
        <span v-if="question.kind === 'trip' && question.total > 1">
          {{ question.position }} of {{ question.total }}
        </span>
      </header>

      <div
        class="restore-dialog__body"
        tabindex="0"
        role="region"
        aria-label="Backup comparison"
      >
        <dl v-if="question.kind === 'trip'">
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
          :aria-disabled="!ready"
          @click="answer(false)"
        >
          {{ question.kind === 'trip' ? 'Keep my trip' : 'Keep my rates' }}
        </button>
        <button
          type="button"
          class="restore-dialog__replace"
          :aria-disabled="!ready"
          :tabindex="ready ? 0 : -1"
          @click="answer(true)"
        >
          {{
            question.kind === 'trip'
              ? 'Replace with the backup'
              : 'Update rates'
          }}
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
  padding: calc(16px + env(safe-area-inset-top)) 16px
    calc(16px + env(safe-area-inset-bottom));
}

.restore-dialog__backdrop {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--color-ink) 45%, transparent);
}

.restore-dialog__panel {
  position: relative;
  margin: auto;
  width: min(100%, 32rem);
  max-height: 100%;
  display: flex;
  flex-direction: column;
  color: var(--color-ink);
  background: var(--color-card);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-sm);
  font: var(--text-base)/1.35 var(--font-body);
  overflow-wrap: anywhere;
}

.restore-dialog header,
.restore-dialog footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  flex: none;
}

.restore-dialog header {
  border-bottom: 1px solid var(--color-rule);
}

.restore-dialog header span {
  white-space: nowrap;
  font-weight: 600;
  color: var(--color-pencil);
}

.restore-dialog h2,
.restore-dialog h3 {
  font-family: var(--font-display);
  font-weight: bold;
  line-height: 1.2;
  margin: 0;
}

.restore-dialog h2 {
  font-size: var(--text-2xl);
}
.restore-dialog h3 {
  font-size: var(--text-lg);
  margin: var(--space-4) 0 var(--space-1);
}

.restore-dialog__body {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-4) var(--space-5);
}

.restore-dialog dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--space-1) var(--space-4);
  margin: 0;
  padding-bottom: var(--space-4);
  border-bottom: 1px dashed var(--color-rule);
}

.restore-dialog dd {
  margin: 0;
  font-weight: 600;
}

.restore-dialog__line {
  display: block;
  width: 100%;
  padding: var(--space-2) 0;
  margin: 0;
  text-align: left;
  color: inherit;
  font: inherit;
}

.restore-dialog__line + .restore-dialog__line {
  border-top: 1px dashed var(--color-rule);
}

.restore-dialog__line strong {
  display: block;
  font-weight: 600;
}

.restore-dialog button {
  cursor: pointer;
  min-height: var(--tap-target);
}

.restore-dialog__more {
  white-space: nowrap;
  font-weight: 600;
  color: var(--color-accent-info);
}

.restore-dialog [aria-expanded='true'] svg {
  transform: rotate(180deg);
}

.restore-dialog footer {
  border-top: 1px solid var(--color-rule);
  flex-wrap: wrap;
  gap: var(--space-2);
}

.restore-dialog footer button {
  flex: 1 0 auto;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-stamp);
  border: 1px solid var(--color-ink);
  color: var(--color-ink);
  font-weight: 600;
}

.restore-dialog footer .restore-dialog__replace {
  background: var(--color-accent-danger);
  border-color: var(--color-accent-danger);
  color: var(--color-on-accent);
}

.restore-dialog footer button[aria-disabled='true'] {
  cursor: default;
  opacity: 0.55;
}

.restore-dialog :focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}
.restore-dialog .restore-dialog__body:focus-visible {
  outline-offset: -3px;
}
</style>
