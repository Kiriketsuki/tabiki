<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import './map-tools.css'
import { computed, ref } from 'vue'
import { wayNote, wayWords } from '../utils/way-words'
import { useMapCard } from '@/domains/map/composables/use-dismissible-overlay'
import type { RouteThreadTooltipData } from '@/domains/map/composables/use-route-layer'

const props = defineProps<{
  route: RouteThreadTooltipData | null
}>()

const emit = defineEmits<{ close: [] }>()

const cardRef = ref<HTMLElement | null>(null)

useMapCard(
  cardRef,
  computed(() => props.route !== null),
  () => emit('close'),
)
</script>

<template>
  <section
    v-if="route"
    ref="cardRef"
    data-map-card="route"
    role="dialog"
    tabindex="-1"
    class="map-leaf"
    aria-label="Way to the next stop"
    data-testid="route-card"
  >
    <header>
      <div>
        <small>Way to the next stop</small>
        <strong>
          <FieldIcon
            :name="route.mode === 'transit' ? 'transport' : route.mode"
          />
          {{ wayWords(route) }}
        </strong>
        <small>
          {{ route.day_label }}
          <span v-if="wayNote(route)"> · {{ wayNote(route) }}</span>
        </small>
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
  </section>
</template>
