<script setup lang="ts">
defineProps<{
  kind?: 'primary' | 'quiet'
  type?: 'button' | 'submit' | 'reset'
  busy?: boolean
  disabled?: boolean
}>()
</script>

<template>
  <button
    class="paper-button"
    :type="type ?? 'button'"
    :data-kind="kind"
    :disabled="busy || disabled"
    :aria-busy="busy || undefined"
  >
    <slot />
  </button>
</template>
