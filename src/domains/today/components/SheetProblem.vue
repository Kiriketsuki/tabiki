<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'

/** Why a change is a problem, or why the last save failed. */
defineProps<{ texts: readonly (string | undefined)[] }>()
</script>

<template>
  <template v-for="text in texts" :key="text">
    <p v-if="text" class="today-problem" role="alert">
      <FieldIcon name="warning" />
      <span>{{ text }}</span>
    </p>
  </template>
</template>
