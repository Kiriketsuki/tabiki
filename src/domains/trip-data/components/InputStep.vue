<script setup lang="ts">
import { PaperButton, PaperChoice } from '@/shared/ui/paper'
import { inject, ref, shallowRef } from 'vue'
import PasteTab from './PasteTab.vue'
import UploadTab from './UploadTab.vue'
import DropTab from './DropTab.vue'

import { TRIP_ACTIONS_KEY } from '../injection-keys'
import type { InputWay } from '../types/import-types'

const emit = defineEmits<{
  submit: [data: Map<string, string>]
  change: []
}>()

const activeTab = defineModel<InputWay>('way', { default: 'upload' })
const newTrip = inject(TRIP_ACTIONS_KEY, null)?.newTrip
/** The focus goes back to this button when the form closes. */
const clicked = shallowRef<EventTarget | null>(null)
const tabData = ref<Map<string, string> | null>(null)

// A finger cannot drop a folder on a page.
const hasMouse = globalThis.matchMedia?.('(any-pointer: fine)')?.matches ?? true

const ways: Array<{ value: InputWay | 'new'; label: string }> = [
  { value: 'upload', label: 'File' },
  { value: 'paste', label: 'Text' },
  ...(hasMouse ? [{ value: 'drop' as const, label: 'Folder' }] : []),
  ...(newTrip ? [{ value: 'new' as const, label: 'New' }] : []),
]

/** "New" needs no file, so it opens the form of a new trip over this page. */
function choose(way: InputWay | 'new') {
  if (way === 'new') return newTrip?.(clicked.value)
  activeTab.value = way
  tabData.value = null
  emit('change')
}

function onTabData(data: Map<string, string> | null) {
  tabData.value = data
  emit('change')
}

// A chosen file is a clear choice, so it needs no "Next".
function onFile(data: Map<string, string> | null) {
  emit('change')
  if (data) emit('submit', data)
}

function onNext() {
  if (tabData.value !== null) {
    emit('submit', tabData.value)
  }
}
</script>

<template>
  <div class="input-step">
    <PaperChoice
      :model-value="activeTab"
      :items="ways"
      aria-label="Where the trip comes from"
      @click.capture="clicked = $event.target"
      @update:model-value="choose($event as InputWay | 'new')"
    />

    <PasteTab v-if="activeTab === 'paste'" @data="onTabData" />
    <UploadTab v-else-if="activeTab === 'upload'" @data="onFile" />
    <DropTab v-else-if="activeTab === 'drop'" @data="onTabData" />

    <!-- A file goes on by itself. -->
    <PaperButton
      v-if="activeTab === 'paste' || activeTab === 'drop'"
      kind="primary"
      :disabled="tabData === null"
      @click="onNext"
    >
      Next
    </PaperButton>
  </div>
</template>

<style scoped>
.input-step {
  display: grid;
  gap: var(--paper-margin);
  min-inline-size: 0;
}

.input-step :deep(.paper-choice) {
  display: flex;
  flex-wrap: wrap;
}

.input-step :deep(.paper-choice button) {
  flex: 1 0 0;
  min-inline-size: max-content;
}
</style>
