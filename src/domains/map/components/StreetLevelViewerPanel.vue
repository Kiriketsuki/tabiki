<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import './map-tools.css'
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
const title = 'Street photo'
const dateAndTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
const capturedLabel = computed(() => {
  const date = new Date(point.value?.captured_at || NaN)
  return Number.isNaN(date.getTime())
    ? 'Tabiki does not know the date'
    : dateAndTime.format(date)
})
const statusLabel = computed(() => {
  if (!props.online) return 'No signal'
  if (props.status === 'loading') return 'Looking for street photos…'
  if (props.status === 'error') return 'Street photos do not work now'
  return ''
})

function openWeb(): void {
  if (!viewerUrl.value) return
  emit('open-web', viewerUrl.value)
}
</script>

<template>
  <Transition name="map-leaf">
    <section
      v-if="visible"
      ref="panelRef"
      data-map-card="street-level"
      class="map-leaf"
      role="dialog"
      :aria-labelledby="titleId"
      tabindex="-1"
      data-testid="street-level-viewer-panel"
    >
      <header>
        <div>
          <small>Photos by Mapillary</small>
          <h3 :id="titleId">{{ title }}</h3>
          <small v-if="statusLabel">{{ statusLabel }}</small>
        </div>
        <PaperButton
          kind="quiet"
          class="paper-edge"
          aria-label="Close"
          @click="emit('close')"
        >
          <FieldIcon name="close" />
        </PaperButton>
      </header>

      <img
        v-if="selection?.point?.thumbnail_url"
        :src="selection.point.thumbnail_url"
        :alt="title"
        loading="lazy"
      />

      <dl class="map-facts">
        <div>
          <dt>Date of the photo</dt>
          <dd>{{ capturedLabel }}</dd>
        </div>
      </dl>
      <p v-if="error" class="street-level__error">{{ error }}</p>
      <p v-else-if="!selection">Tap a point on the map to see its photo.</p>
      <p v-if="showTokenWarning" data-testid="street-level-token-warning">
        Street photos are not available yet.
      </p>

      <div class="map-actions">
        <PaperButton
          kind="primary"
          :disabled="!viewerUrl"
          data-testid="street-level-open-web"
          @click="openWeb"
        >
          Open the photo in Mapillary
        </PaperButton>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.street-level__error {
  color: var(--paper-pen);
}
</style>
