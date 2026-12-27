<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'
import PasteTab from './PasteTab.vue'
import UploadTab from './UploadTab.vue'
import DropTab from './DropTab.vue'
import FormBuilderTab from './FormBuilderTab.vue'

type TabId = 'paste' | 'upload' | 'drop' | 'builder'

const emit = defineEmits<{
  submit: [data: Map<string, string>]
  change: []
}>()

const activeTab = ref<TabId>('paste')
const tabData = ref<Map<string, string> | null>(null)

const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'paste', label: 'Paste' },
  { id: 'upload', label: 'Upload' },
  { id: 'drop', label: 'Folder' },
  { id: 'builder', label: 'Builder' },
]

function selectTab(id: TabId) {
  activeTab.value = id
  tabData.value = null
  emit('change')
}

function onTabData(data: Map<string, string> | null) {
  tabData.value = data
  emit('change')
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
  <div
    class="flex flex-col gap-0 rounded-[var(--radius-card)] shadow-[var(--shadow-sm)] overflow-hidden"
    style="background: var(--color-surface)"
  >
    <!-- Tab bar -->
    <div class="flex border-b" style="border-color: var(--color-border)">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 px-1 py-3 transition-colors focus:outline-none sm:flex-none sm:gap-2 sm:px-4"
        :style="{
          fontFamily: 'var(--font-body)',
          fontSize: 'var(--text-sm)',
          color:
            activeTab === tab.id ? 'var(--color-ink)' : 'var(--color-ink-dim)',
          borderBottom:
            activeTab === tab.id
              ? '2px solid var(--color-accent-primary)'
              : '2px solid transparent',
          marginBottom: '-1px',
          background: 'transparent',
        }"
        @click="selectTab(tab.id)"
      >
        <!-- Clipboard icon (paste) -->
        <FieldIcon
          v-if="tab.id === 'paste'"
          name="paste"
          width="14"
          height="14"
        />
        <!-- Upload-cloud icon (upload) -->
        <FieldIcon
          v-else-if="tab.id === 'upload'"
          name="upload"
          width="14"
          height="14"
        />
        <!-- Folder icon (drop) -->
        <FieldIcon
          v-else-if="tab.id === 'drop'"
          name="folder"
          width="14"
          height="14"
        />
        <!-- Wrench icon (builder) -->
        <FieldIcon
          v-else-if="tab.id === 'builder'"
          name="builder"
          width="14"
          height="14"
        />

        {{ tab.label }}
      </button>
    </div>

    <!-- Tab content -->
    <div class="p-4">
      <PasteTab v-if="activeTab === 'paste'" @data="onTabData" />
      <UploadTab v-else-if="activeTab === 'upload'" @data="onTabData" />
      <DropTab v-else-if="activeTab === 'drop'" @data="onTabData" />
      <FormBuilderTab
        v-else-if="activeTab === 'builder'"
        @data="onBuilderData"
      />
    </div>

    <!-- Footer with Next button. The builder has its own Next and Import. -->
    <div v-if="activeTab !== 'builder'" class="flex justify-end px-4 pb-4">
      <button
        type="button"
        :disabled="tabData === null"
        class="rounded-[var(--radius-stamp)] px-5 py-2 font-medium shadow-[var(--shadow-sm)] transition-opacity"
        style="
          background: var(--color-accent-primary);
          color: var(--color-on-accent);
          font-family: var(--font-body);
          font-size: var(--text-sm);
        "
        :style="{
          opacity: tabData === null ? '0.4' : '1',
          cursor: tabData === null ? 'not-allowed' : 'pointer',
        }"
        @click="onNext"
      >
        <FieldIcon name="next" /> Next
      </button>
    </div>
  </div>
</template>
