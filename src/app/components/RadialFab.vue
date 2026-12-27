<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const emit = defineEmits<{
  (e: 'new'): void
  (e: 'import'): void
}>()

const props = defineProps<{
  /** When true, outside-tap and Escape are ignored (e.g. a modal is open). */
  suppressClose?: boolean
}>()

const open = ref(false)
const rootRef = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const leftRef = ref<HTMLButtonElement | null>(null)
const rightRef = ref<HTMLButtonElement | null>(null)
const route = useRoute()

function toggle(): void {
  open.value = !open.value
}

function close(): void {
  if (open.value) open.value = false
}

function focus(): void {
  trigger.value?.focus({ preventScroll: true })
}

function selectNew(): void {
  close()
  focus()
  emit('new')
}

function selectImport(): void {
  open.value = false
  emit('import')
}

function onDocPointer(evt: PointerEvent): void {
  if (!open.value || props.suppressClose) return
  const target = evt.target as Node | null
  if (rootRef.value && target && !rootRef.value.contains(target)) {
    close()
  }
}

function onKey(evt: KeyboardEvent): void {
  if (!open.value) return
  if (evt.key === 'Escape' && !props.suppressClose) {
    close()
    focus()
    return
  }
  if (evt.key === 'ArrowRight') {
    rightRef.value?.focus()
  } else if (evt.key === 'ArrowLeft') {
    leftRef.value?.focus()
  }
}

watch(
  () => route.fullPath,
  () => close(),
)

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onKey)
})

defineExpose({ close, focus })
</script>

<template>
  <div ref="rootRef" class="radial-fab" :class="{ 'radial-fab--open': open }">
    <div v-show="open" class="radial-fab__radial">
      <button
        ref="leftRef"
        type="button"
        class="paper-button radial-fab__slice"
        aria-label="Start a new trip"
        @click="selectNew"
        @keydown.enter.prevent="selectNew"
        @keydown.space.prevent="selectNew"
      >
        New trip
      </button>
      <button
        ref="rightRef"
        type="button"
        class="paper-button radial-fab__slice"
        aria-label="Import a trip"
        @click="selectImport"
        @keydown.enter.prevent="selectImport"
        @keydown.space.prevent="selectImport"
      >
        Import
      </button>
    </div>

    <button
      ref="trigger"
      type="button"
      class="paper-button radial-fab__button"
      data-kind="primary"
      :aria-label="open ? 'Close menu' : 'New trip or import'"
      :aria-expanded="open"
      @click="toggle"
    >
      <FieldIcon :name="open ? 'close' : 'add'" />
    </button>
  </div>
</template>

<style scoped>
.radial-fab {
  display: contents;
}

.radial-fab__button {
  place-self: center;
  width: var(--paper-hit);
  height: var(--paper-hit);
}

.radial-fab__radial {
  display: grid;
  grid-row: 1;
  grid-column: 1 / -1;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--paper-gap);
  max-height: calc(3 * var(--paper-hit));
  overflow: auto;
  padding: var(--paper-unit);
  margin: calc(-1 * var(--paper-unit));
}
</style>
