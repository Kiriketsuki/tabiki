<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'
import type { SavedMap } from '@/domains/map/services/saved-map'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { logger } from '@/shared/logger'
import FieldIcon from '@/shared/ui/FieldIcon.vue'

defineProps<{ trip: FullTrip; savedMap: SavedMap | null }>()
const emit = defineEmits<{ saved: [] }>()

// The panel brings the map code, so it loads only after a tap.
const Panel = defineAsyncComponent({
  loader: () => import('@/domains/map/components/TripMapSave.vue'),
  errorComponent: { render: () => null },
  onError: (error, _retry, fail) => {
    logger.error('[today] the panel for the map did not load', error)
    state.value = 'failed'
    fail()
  },
})
const state = ref<'closed' | 'open' | 'failed'>('closed')
const panel = useTemplateRef<{
  open: () => Promise<void>
  map: SavedMap | null | undefined
}>('panel')
watch(panel, (loaded) => void loaded?.open())
watch(
  () => panel.value?.map,
  () => emit('saved'),
)

function open(): void {
  if (panel.value) void panel.value.open()
  else state.value = 'open'
}

const online = ref(navigator.onLine)
const readSignal = () => (online.value = navigator.onLine)
onMounted(() => {
  window.addEventListener('online', readSignal)
  window.addEventListener('offline', readSignal)
})
onUnmounted(() => {
  window.removeEventListener('online', readSignal)
  window.removeEventListener('offline', readSignal)
})
const text = computed(() =>
  state.value === 'failed'
    ? 'Tabiki could not open the map. Try again.'
    : 'Save the map for use without a signal',
)
</script>

<template>
  <button
    v-if="online && !savedMap"
    type="button"
    class="today-link today-save-map"
    aria-haspopup="dialog"
    @click="open"
  >
    <FieldIcon name="download" />
    {{ text }}
  </button>
  <Panel v-if="state === 'open'" ref="panel" :trip="trip" panel-only />
</template>
