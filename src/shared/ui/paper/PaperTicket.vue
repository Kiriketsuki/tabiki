<script setup lang="ts">
defineProps<{ code?: string }>()
</script>

<template>
  <div class="paper-ticket">
    <div><slot /></div>
    <div v-if="code?.trim()">
      <small><slot name="label">Booking code</slot></small>
      <div class="paper-code">
        <code dir="ltr">{{ code }}</code>
        <slot name="copy" :code="code" />
      </div>
      <slot name="feedback" />
    </div>
  </div>
</template>
