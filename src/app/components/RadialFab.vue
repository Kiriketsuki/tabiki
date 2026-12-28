<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'
import { useRoute } from 'vue-router'

type Choice = 'stop' | 'booking' | 'new' | 'import'
const emit = defineEmits<{ choose: [choice: Choice] }>()

const props = defineProps<{
  /** When true, outside-tap and Escape are ignored (e.g. a modal is open). */
  suppressClose?: boolean
  /** The open page shows a trip that the person can change. */
  inTrip?: boolean
}>()

// The things of the open trip come first, because the person is at work on it.
const choices = computed(() => [
  ...(props.inTrip
    ? ([
        { choice: 'stop', text: 'Stop', label: 'Add a stop' },
        { choice: 'booking', text: 'Booking', label: 'Add a booking' },
      ] as const)
    : []),
  { choice: 'new', text: 'New trip', label: 'Start a new trip' } as const,
  { choice: 'import', text: 'Import', label: 'Import a trip' } as const,
])

const open = ref(false)
const rootRef = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const slices = useTemplateRef<HTMLButtonElement[]>('slices')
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

function select(choice: Choice): void {
  close()
  // A window gives the focus back to this button. A new page takes it itself.
  if (choice === 'new' || choice === 'stop') focus()
  emit('choose', choice)
}

/** The arrows go through the choices. From the button, they start at an end. */
function move(step: 1 | -1): void {
  const all = slices.value ?? []
  const at = all.indexOf(document.activeElement as HTMLButtonElement)
  const start = step === 1 ? all.length - 1 : 0
  all[at === -1 ? start : at + step]?.focus()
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
    move(1)
  } else if (evt.key === 'ArrowLeft') {
    move(-1)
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
    <div v-show="open" class="radial-fab__radial paper-actions">
      <button
        v-for="{ choice, text, label } in choices"
        :key="choice"
        ref="slices"
        type="button"
        class="paper-button radial-fab__slice"
        :aria-label="label"
        @click="select(choice)"
        @keydown.enter.prevent="select(choice)"
        @keydown.space.prevent="select(choice)"
      >
        {{ text }}
      </button>
    </div>

    <button
      ref="trigger"
      type="button"
      class="paper-button radial-fab__button tab-action"
      :data-kind="open ? 'primary' : 'quiet'"
      :aria-label="
        open
          ? 'Close menu'
          : inTrip
            ? 'Add to this trip'
            : 'Add. New trip or import'
      "
      :aria-expanded="open"
      @click="toggle"
    >
      <FieldIcon :name="open ? 'close' : 'add'" />
      <span v-if="!open">Add</span>
    </button>
  </div>
</template>

<style scoped>
.radial-fab {
  display: contents;
}

.radial-fab__radial {
  /* The words of the open menu do not set the width of the bar below it. */
  contain: inline-size;
  grid-row: 1;
  grid-column: 1 / -1;
  max-height: calc(3 * var(--paper-hit));
  overflow: auto;
  padding: var(--paper-unit);
  margin: calc(-1 * var(--paper-unit));
}
</style>
