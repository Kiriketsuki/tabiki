<script setup lang="ts">
import { ref } from 'vue'
import PasteTab from './PasteTab.vue'
import UploadTab from './UploadTab.vue'
import DropTab from './DropTab.vue'
import FormBuilderTab from './FormBuilderTab.vue'

type TabId = 'paste' | 'upload' | 'drop' | 'builder'

const emit = defineEmits<{
  submit: [data: Map<string, string>]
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
}

function onTabData(data: Map<string, string> | null) {
  tabData.value = data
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
        class="flex items-center gap-2 px-4 py-3 transition-colors focus:outline-none"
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
        <svg
          v-if="tab.id === 'paste'"
          xmlns="http://www.w3.org/2000/svg"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"
          />
          <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
        </svg>
        <!-- Upload-cloud icon (upload) -->
        <svg
          v-else-if="tab.id === 'upload'"
          xmlns="http://www.w3.org/2000/svg"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="16 16 12 12 8 16" />
          <line x1="12" y1="12" x2="12" y2="21" />
          <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" />
        </svg>
        <!-- Folder icon (drop) -->
        <svg
          v-else-if="tab.id === 'drop'"
          xmlns="http://www.w3.org/2000/svg"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"
          />
        </svg>
        <!-- Wrench icon (builder) -->
        <svg
          v-else-if="tab.id === 'builder'"
          xmlns="http://www.w3.org/2000/svg"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"
          />
        </svg>

        {{ tab.label }}
      </button>
    </div>

    <!-- Tab content -->
    <div class="p-4">
      <PasteTab v-if="activeTab === 'paste'" @data="onTabData" />
      <UploadTab v-else-if="activeTab === 'upload'" @data="onTabData" />
      <DropTab v-else-if="activeTab === 'drop'" @data="onTabData" />
      <FormBuilderTab v-else-if="activeTab === 'builder'" @data="onTabData" />
    </div>

    <!-- Footer with Next button -->
    <div class="flex justify-end px-4 pb-4">
      <button
        type="button"
        :disabled="tabData === null"
        class="rounded-[var(--radius-stamp)] px-5 py-2 font-medium shadow-[var(--shadow-sm)] transition-opacity"
        style="
          background: var(--color-accent-primary);
          color: white;
          font-family: var(--font-body);
          font-size: var(--text-sm);
        "
        :style="{
          opacity: tabData === null ? '0.4' : '1',
          cursor: tabData === null ? 'not-allowed' : 'pointer',
        }"
        @click="onNext"
      >
        Next →
      </button>
    </div>
  </div>
</template>
