<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import FieldIcon from '../FieldIcon.vue'

defineProps<{
  label: string
  name: string
  detail?: string
  time?: string
  meta?: string
  hand?: boolean
}>()

const attrs = useAttrs()
/** A row that opens at its own place points down. Any other row leads away. */
const sign = computed(() => {
  const isOpen = attrs['aria-expanded']
  if (isOpen === undefined) return 'next'
  return isOpen === true || isOpen === 'true' ? 'up' : 'down'
})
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
    <FieldIcon :name="sign" />
  </button>
</template>
