<script setup lang="ts">
defineProps<{ title: string; detail?: string; hand?: boolean }>()
</script>

<template>
  <header class="paper-title">
    <slot name="before" />
    <div>
      <h1 :class="{ 'tabiki-hand': hand }">
        <bdi dir="auto">{{ title }}</bdi>
      </h1>
      <small v-if="detail">{{ detail }}</small>
    </div>
    <slot name="action" />
  </header>
</template>
