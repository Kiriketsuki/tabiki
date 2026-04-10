<script setup lang="ts">
import { computed } from 'vue'
import {
  buildMapillaryWebUrl,
  type StreetLevelSelection,
  type StreetLevelStatus,
} from '@/domains/map/composables/use-streetlevel-layer'

const props = withDefaults(
  defineProps<{
    readonly visible: boolean
    readonly selection: StreetLevelSelection | null
    readonly status?: StreetLevelStatus
    readonly online?: boolean
    readonly error?: string | null
  }>(),
  {
    status: 'idle',
    online: true,
    error: null,
  },
)

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'open-web', url: string): void
}>()

const point = computed(() => props.selection?.point ?? null)
const viewerUrl = computed(() =>
  point.value ? point.value.viewer_url || buildMapillaryWebUrl(point.value.image_key) : '',
)
const title = computed(() => point.value?.image_key ?? 'Street-level imagery')
const capturedLabel = computed(() =>
  point.value?.captured_at ? new Date(point.value.captured_at).toLocaleString() : 'Capture time unavailable',
)
const coordinateLabel = computed(() =>
  point.value ? `${point.value.lat.toFixed(5)}, ${point.value.lng.toFixed(5)}` : '',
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
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="translate-y-3 opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-3 opacity-0"
  >
    <section
      v-if="visible"
      class="pointer-events-auto rounded-[1.6rem] border border-white/10 bg-slate-950/94 p-4 text-white shadow-2xl backdrop-blur"
      aria-label="Street-level viewer panel"
      data-testid="street-level-viewer-panel"
    >
      <div class="flex items-start justify-between gap-4">
        <div>
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.26em] text-amber-200/75"
          >
            Street level
          </p>
          <h3 class="mt-2 text-xl font-semibold text-white">
            {{ title }}
          </h3>
          <p class="mt-1 text-sm text-slate-300">
            {{ statusLabel }}
          </p>
        </div>

        <button
          type="button"
          class="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-200 transition-colors hover:bg-white/10"
          aria-label="Close street-level panel"
          @click="emit('close')"
        >
          Close
        </button>
      </div>

      <div
        v-if="selection?.point?.thumbnail_url"
        class="mt-4 overflow-hidden rounded-[1.2rem] border border-white/8 bg-white/4"
      >
        <img
          :src="selection.point.thumbnail_url"
          :alt="title"
          class="h-40 w-full object-cover"
          loading="lazy"
        />
      </div>

      <dl class="mt-4 grid gap-3 text-sm text-slate-200">
        <div class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2">
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Captured
          </dt>
          <dd class="mt-1">
            {{ capturedLabel }}
          </dd>
        </div>

        <div class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2">
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Coordinates
          </dt>
          <dd class="mt-1">
            {{ coordinateLabel || 'Unknown' }}
          </dd>
        </div>

        <div
          v-if="selection?.point?.sequence_id"
          class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2"
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Sequence
          </dt>
          <dd class="mt-1">
            {{ selection.point.sequence_id }}
          </dd>
        </div>

        <div
          v-if="error"
          class="rounded-2xl border border-rose-300/20 bg-rose-400/10 px-3 py-2 text-rose-100"
        >
          {{ error }}
        </div>

        <div
          v-else-if="!selection"
          class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2 text-slate-300"
        >
          Select a Mapillary coverage point to preview the image.
        </div>
      </dl>

      <div class="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          :disabled="!viewerUrl"
          class="rounded-full border border-sky-200/30 bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-transform duration-150 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
          data-testid="street-level-open-web"
          @click="openWeb"
        >
          Open Mapillary
        </button>

      </div>
    </section>
  </Transition>
</template>
