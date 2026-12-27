<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, nextTick, onScopeDispose, ref, useId, watch } from 'vue'
import {
  buildMapillaryWebUrl,
  type StreetLevelSelection,
  type StreetLevelStatus,
} from '@/domains/map/composables/use-streetlevel-layer'
import { useDismissibleOverlay } from '@/domains/map/composables/use-dismissible-overlay'

const props = withDefaults(
  defineProps<{
    readonly visible: boolean
    readonly selection: StreetLevelSelection | null
    readonly status?: StreetLevelStatus
    readonly online?: boolean
    readonly error?: string | null
    readonly mapillaryToken?: string
  }>(),
  {
    status: 'idle',
    online: true,
    error: null,
    mapillaryToken: '',
  },
)

const showTokenWarning = computed(
  () => props.mapillaryToken.trim().length === 0,
)

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'open-web', url: string): void
}>()

const titleId = useId()
const panelRef = ref<HTMLElement | null>(null)
const previouslyFocused = ref<HTMLElement | null>(null)

useDismissibleOverlay({
  isOpen: computed(() => props.visible),
  onClose: () => emit('close'),
  rootRef: panelRef,
  dismissOn: ['esc'],
})

watch(
  () => props.visible,
  async (isVisible) => {
    if (typeof document === 'undefined') return
    if (isVisible) {
      previouslyFocused.value =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      await nextTick()
      panelRef.value?.focus()
    } else {
      previouslyFocused.value?.focus?.()
      previouslyFocused.value = null
    }
  },
)

onScopeDispose(() => {
  const target = previouslyFocused.value
  if (target && target.isConnected) {
    target.focus()
  }
  previouslyFocused.value = null
})

const point = computed(() => props.selection?.point ?? null)
const viewerUrl = computed(() =>
  point.value
    ? point.value.viewer_url || buildMapillaryWebUrl(point.value.image_key)
    : '',
)
const title = computed(() => point.value?.image_key ?? 'Street-level imagery')
const capturedLabel = computed(() =>
  point.value?.captured_at
    ? new Date(point.value.captured_at).toLocaleString()
    : 'Capture time unavailable',
)
const coordinateLabel = computed(() =>
  point.value
    ? `${point.value.lat.toFixed(5)}, ${point.value.lng.toFixed(5)}`
    : '',
)
const statusLabel = computed(() => {
  if (!props.online) return 'Offline'
  if (props.status === 'loading') return 'Loading coverage'
  if (props.status === 'error') return 'Coverage unavailable'
  if (props.status === 'ready') return 'Coverage ready'
  return 'Idle'
})

function openWeb(): void {
  if (!viewerUrl.value) return
  emit('open-web', viewerUrl.value)
}
</script>

<template>
  <Transition
    enter-active-class="transition duration-(--motion-panel) ease-(--ease-enter)"
    enter-from-class="translate-y-3 opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition duration-(--motion-feedback) ease-(--ease-exit)"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-3 opacity-0"
  >
    <section
      v-if="visible"
      ref="panelRef"
      data-map-card="street-level"
      class="pointer-events-auto border p-4 shadow-[var(--shadow-lg)] focus:outline-none"
      style="
        border-radius: var(--radius-modal);
        border-color: var(--color-border);
        background-color: var(--color-surface);
        color: var(--color-ink);
        font-family: var(--font-body);
      "
      role="dialog"
      :aria-labelledby="titleId"
      tabindex="-1"
      data-testid="street-level-viewer-panel"
    >
      <div class="flex items-start justify-between gap-4">
        <div>
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.26em]"
            style="color: var(--color-accent-primary)"
          >
            Street level
          </p>
          <h3
            :id="titleId"
            class="mt-2 text-xl font-semibold"
            style="font-family: var(--font-display); color: var(--color-ink)"
          >
            {{ title }}
          </h3>
          <p class="mt-1 text-sm" style="color: var(--color-ink-dim)">
            {{ statusLabel }}
          </p>
        </div>

        <button
          type="button"
          class="border px-3 py-1.5 text-sm transition-colors hover:bg-[color:var(--color-bg)]"
          style="
            border-radius: var(--radius-stamp);
            border-color: var(--color-border);
            background-color: var(--color-surface);
            color: var(--color-ink);
          "
          aria-label="Close street-level panel"
          @click="emit('close')"
        >
          <FieldIcon name="close" /> Close
        </button>
      </div>

      <div
        v-if="selection?.point?.thumbnail_url"
        class="mt-4 overflow-hidden border"
        style="
          border-radius: var(--radius-card);
          border-color: var(--color-border);
          background-color: var(--color-bg);
        "
      >
        <img
          :src="selection.point.thumbnail_url"
          :alt="title"
          class="h-40 w-full object-cover"
          loading="lazy"
        />
      </div>

      <dl class="mt-4 grid gap-3 text-sm" style="color: var(--color-ink)">
        <div
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            Captured
          </dt>
          <dd
            class="mt-1"
            style="font-family: var(--font-mono); color: var(--color-pencil)"
          >
            {{ capturedLabel }}
          </dd>
        </div>

        <div
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            Coordinates
          </dt>
          <dd
            class="mt-1"
            style="font-family: var(--font-mono); color: var(--color-pencil)"
          >
            {{ coordinateLabel || 'Unknown' }}
          </dd>
        </div>

        <div
          v-if="selection?.point?.sequence_id"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            Sequence
          </dt>
          <dd class="mt-1" style="font-family: var(--font-mono)">
            {{ selection.point.sequence_id }}
          </dd>
        </div>

        <div
          v-if="error"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-accent-danger);
            background-color: var(--color-surface);
            color: var(--color-accent-danger);
          "
        >
          {{ error }}
        </div>

        <div
          v-else-if="!selection"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
            color: var(--color-ink-dim);
          "
        >
          Select a Mapillary coverage point to preview the image.
        </div>
      </dl>

      <div
        v-if="showTokenWarning"
        class="mt-4 border px-3 py-3 text-sm"
        style="
          border-radius: var(--radius-card);
          border-color: var(--color-accent-warning, var(--color-border));
          background-color: var(--color-bg);
          color: var(--color-ink);
        "
        data-testid="street-level-token-warning"
      >
        <p class="font-semibold">Street-level photos aren't available yet.</p>
        <p class="mt-1" style="color: var(--color-ink-dim)">
          <a
            href="/settings"
            class="underline transition-colors hover:text-[color:var(--color-accent-primary)]"
            style="color: var(--color-accent-primary)"
          >
            Set up in Settings <FieldIcon name="next" />
          </a>
        </p>
      </div>

      <div class="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          :disabled="!viewerUrl"
          class="border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          style="
            border-radius: var(--radius-stamp);
            border-color: var(--color-accent-primary);
            background-color: var(--color-accent-primary);
            color: var(--color-surface);
          "
          data-testid="street-level-open-web"
          @click="openWeb"
        >
          Open Mapillary
        </button>
      </div>
    </section>
  </Transition>
</template>
