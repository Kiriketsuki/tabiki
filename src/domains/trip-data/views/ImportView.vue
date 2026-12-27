<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import ImportFlow from '../components/ImportFlow.vue'
</script>

<template>
  <div class="mx-auto max-w-3xl px-4 py-6">
    <h1
      class="mb-2"
      :style="{
        fontFamily: 'var(--font-display)',
        fontSize: 'var(--text-2xl)',
        color: 'var(--color-ink)',
        fontWeight: 700,
      }"
    >
      <FieldIcon name="upload" /> Import Trip
    </h1>
    <ImportFlow />
  </div>
</template>
