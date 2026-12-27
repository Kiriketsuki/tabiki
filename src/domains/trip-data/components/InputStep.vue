<script setup lang="ts">
import { PaperButton, PaperChoice } from '@/shared/ui/paper'
import { ref } from 'vue'
import PasteTab from './PasteTab.vue'
import UploadTab from './UploadTab.vue'
import DropTab from './DropTab.vue'
import FormBuilderTab from './FormBuilderTab.vue'

import type { InputWay } from '../types/import-types'

const emit = defineEmits<{
  submit: [data: Map<string, string>]
  change: []
}>()

const activeTab = defineModel<InputWay>('way', { default: 'upload' })
const tabData = ref<Map<string, string> | null>(null)

// A finger cannot drop a folder on a page.
const hasMouse = globalThis.matchMedia?.('(any-pointer: fine)')?.matches ?? true

const ways: Array<{ value: InputWay; label: string }> = [
  { value: 'upload', label: 'File' },
  { value: 'paste', label: 'Text' },
  ...(hasMouse ? [{ value: 'drop' as const, label: 'Folder' }] : []),
  { value: 'builder', label: 'New' },
]

function selectTab(id: InputWay) {
  activeTab.value = id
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

function onBuilderData(data: Map<string, string>) {
  emit('submit', data)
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
      @update:model-value="selectTab($event as InputWay)"
    />

    <PasteTab v-if="activeTab === 'paste'" @data="onTabData" />
    <UploadTab v-else-if="activeTab === 'upload'" @data="onFile" />
    <DropTab v-else-if="activeTab === 'drop'" @data="onTabData" />
    <FormBuilderTab v-else-if="activeTab === 'builder'" @data="onBuilderData" />

    <!-- A file goes on by itself, and the builder has its own Next and Import. -->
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
</style>
