<script setup lang="ts">
import FieldIcon from '../FieldIcon.vue'

defineProps<{
  label: string
  name: string
  detail?: string
  time?: string
  meta?: string
  hand?: boolean
}>()
</script>

<template>
  <button type="button" class="paper-row">
    <span>
      <strong>{{ label }}</strong>
      <small v-if="detail">{{ detail }}</small>
    </span>
    <bdi dir="auto" :class="{ 'tabiki-hand': hand }">{{ name }}</bdi>
    <small v-if="time || meta" class="paper-meta">
      <bdi v-if="time" dir="ltr">{{ time }}</bdi>
      <span v-if="meta">{{ meta }}</span>
    </small>
    <FieldIcon name="next" />
  </button>
</template>
