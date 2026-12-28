<script setup lang="ts">
defineProps<{ kind?: 'status' | 'alert' | 'test' | 'empty' }>()
</script>

<template>
  <div
    class="paper-message"
    :data-kind="kind"
    :role="kind === 'empty' ? undefined : kind === 'alert' ? 'alert' : 'status'"
  >
    <span><slot /></span>
    <slot name="action" />
  </div>
</template>
