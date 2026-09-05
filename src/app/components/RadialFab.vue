<script setup lang="ts">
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
const leftRef = ref<SVGPathElement | null>(null)
const rightRef = ref<SVGPathElement | null>(null)
const route = useRoute()

function toggle(): void {
  open.value = !open.value
}

function close(): void {
  if (open.value) open.value = false
}

function selectNew(): void {
  open.value = false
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

defineExpose({ close })
</script>

<template>
  <div ref="rootRef" class="radial-fab" :class="{ 'radial-fab--open': open }">
    <div class="radial-fab__radial" :aria-hidden="!open">
      <svg viewBox="0 0 140 70" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <path id="rfab-arcL" d="M 18 70 A 52 52 0 0 1 70 18" />
          <path id="rfab-arcR" d="M 70 18 A 52 52 0 0 1 122 70" />
        </defs>

        <path
          ref="leftRef"
          class="radial-fab__slice"
          d="M 70 70 L 0 70 A 70 70 0 0 1 70 0 Z"
          :tabindex="open ? 0 : -1"
          role="button"
          aria-label="Start a new trip"
          @click="selectNew"
          @keydown.enter.prevent="selectNew"
          @keydown.space.prevent="selectNew"
        />
        <path
          ref="rightRef"
          class="radial-fab__slice"
          d="M 70 70 L 70 0 A 70 70 0 0 1 140 70 Z"
          :tabindex="open ? 0 : -1"
          role="button"
          aria-label="Import a trip"
          @click="selectImport"
          @keydown.enter.prevent="selectImport"
          @keydown.space.prevent="selectImport"
        />

        <line class="radial-fab__divider" x1="70" y1="16" x2="70" y2="0" />
        <line
          class="radial-fab__divider"
          x1="0"
          y1="70"
          x2="16"
          y2="70"
          opacity="0.5"
        />
        <line
          class="radial-fab__divider"
          x1="124"
          y1="70"
          x2="140"
          y2="70"
          opacity="0.5"
        />

        <text class="radial-fab__label">
          <textPath href="#rfab-arcL" startOffset="50%" text-anchor="middle">
            <tspan class="radial-fab__glyph">+</tspan>
            <tspan dx="3">New Trip</tspan>
          </textPath>
        </text>
        <text class="radial-fab__label">
          <textPath href="#rfab-arcR" startOffset="50%" text-anchor="middle">
            <tspan>Import</tspan>
            <tspan class="radial-fab__glyph" dx="3">↑</tspan>
          </textPath>
        </text>
      </svg>
    </div>

    <button
      type="button"
      class="radial-fab__button"
      :aria-label="open ? 'Close menu' : 'New trip menu'"
      :aria-expanded="open"
      @click="toggle"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
@property --rfab-sweep {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

.radial-fab {
  position: absolute;
  top: 0;
  left: 50%;
  width: 0;
  height: 0;
  pointer-events: none;
}

.radial-fab__button {
  position: absolute;
  left: 50%;
  top: 0;
  transform: translate(-50%, -50%);
  width: 56px;
  height: 56px;
  border-radius: var(--radius-full);
  background: var(--color-ink);
  border: 3px solid var(--color-card);
  box-shadow:
    0 6px 16px rgba(0, 0, 0, 0.22),
    0 2px 4px rgba(0, 0, 0, 0.18),
    0 0 0 1px rgba(0, 0, 0, 0.06);
  color: var(--color-on-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
  z-index: 2;
  transition: transform 280ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.radial-fab__button svg {
  width: 22px;
  height: 22px;
}

.radial-fab--open .radial-fab__button {
  transform: translate(-50%, -50%) rotate(135deg);
}

.radial-fab__radial {
  position: absolute;
  left: 50%;
  top: 0;
  width: 140px;
  height: 70px;
  transform: translate(-50%, -100%);
  pointer-events: none;
  --rfab-sweep: 0deg;
  -webkit-mask-image: conic-gradient(
    from 270deg at 50% 100%,
    #000 var(--rfab-sweep),
    transparent 0
  );
  mask-image: conic-gradient(
    from 270deg at 50% 100%,
    #000 var(--rfab-sweep),
    transparent 0
  );
  transition: --rfab-sweep 420ms cubic-bezier(0.2, 0.8, 0.2, 1);
  z-index: 1;
}

.radial-fab--open .radial-fab__radial {
  --rfab-sweep: 180deg;
  pointer-events: auto;
}

.radial-fab__radial svg {
  width: 100%;
  height: 100%;
  display: block;
  overflow: visible;
}

.radial-fab__slice {
  fill: var(--parchment-100);
  fill-opacity: 0.96;
  stroke: var(--color-border);
  stroke-width: 0.6;
  cursor: pointer;
  transition: fill 160ms ease;
  outline: none;
}

.radial-fab__slice:hover,
.radial-fab__slice:focus-visible {
  fill: var(--parchment-200);
  fill-opacity: 1;
}

.radial-fab__slice:focus-visible {
  stroke: var(--color-accent-primary);
  stroke-width: 1.2;
}

.radial-fab__divider {
  stroke: var(--color-rule);
  stroke-width: 0.7;
  stroke-linecap: round;
}

.radial-fab__label {
  font-family: var(--font-display);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.12em;
  fill: var(--color-ink);
  text-transform: uppercase;
  pointer-events: none;
}

.radial-fab__glyph {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0;
}

@media (prefers-reduced-motion: reduce) {
  .radial-fab__radial {
    transition: opacity 180ms ease;
    -webkit-mask-image: none;
    mask-image: none;
    opacity: 0;
  }
  .radial-fab--open .radial-fab__radial {
    opacity: 1;
  }
  .radial-fab__button {
    transition: transform 180ms ease;
  }
}
</style>
