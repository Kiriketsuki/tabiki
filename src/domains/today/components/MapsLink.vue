<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { logger } from '@/shared/logger'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { useAppOpens } from '../composables/use-app-opens'
import { mapsLink, phoneKind, walkLink, type MapPlace } from '../maps-link'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  place?: MapPlace
  stopName: string
  /** The map app then shows the way on foot and not only a pin. */
  isNear?: boolean
}>()

const phone = phoneKind(navigator.userAgent, navigator.maxTouchPoints)
const pin = computed(() => mapsLink(props.place, props.stopName, phone))
const link = computed(
  () => (props.isNear && walkLink(props.place, phone)) || pin.value,
)
// A geo link opens the map app itself. A new tab would stay behind, empty.
const target = computed(() =>
  link.value?.startsWith('https:') ? '_blank' : undefined,
)

const { staysHere, watchTap, forget } = useAppOpens()
/** A computer opens the map in its browser and needs no app. */
const onTap = () => {
  if (phone !== 'other') watchTap()
}

const web = computed(() => mapsLink(props.place, props.stopName, 'other'))
const address = computed(() => props.place?.address?.trim())
const copyText = computed(
  () =>
    address.value ||
    props.place?.name?.trim() ||
    `${props.place?.lat},${props.place?.lng}`,
)
const copyWord = computed(() => (address.value ? 'address' : 'place'))
const copied = ref<'yes' | 'no' | null>(null)
watch(link, forget)
watch(staysHere, () => (copied.value = null))

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(copyText.value)
    copied.value = 'yes'
  } catch (error) {
    logger.error('[maps] the address was not copied', error)
    copied.value = 'no'
  }
}
</script>

<template>
  <a
    v-if="link"
    v-bind="$attrs"
    :href="link"
    :target="target"
    rel="noopener noreferrer"
    @click="onTap"
  >
    <FieldIcon name="route" />
    Open in Maps
  </a>
  <div v-if="link && staysHere" class="maps-help">
    <p role="status">If no map app opens, use one of these.</p>
    <button type="button" @click="copy">Copy the {{ copyWord }}</button>
    <a :href="web" target="_blank" rel="noopener noreferrer">
      Open the map in the browser
    </a>
    <p v-if="copied" role="status">
      {{
        copied === 'yes'
          ? `You copied the ${copyWord}.`
          : `Tabiki could not copy the ${copyWord}.`
      }}
    </p>
  </div>
</template>

<style scoped>
.maps-help {
  display: flex;
  flex: 1 0 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-margin);
}

.maps-help > p {
  flex: 1 0 100%;
}

.maps-help > :is(a, button) {
  display: inline-flex;
  align-items: center;
  min-block-size: var(--paper-hit);
  color: inherit;
  font: var(--paper-text);
  text-align: start;
  text-decoration: underline;
  text-underline-offset: var(--paper-unit);
}
</style>
