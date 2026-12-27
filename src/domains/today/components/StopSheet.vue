<script setup lang="ts">
import type { StopCard } from '../today-screen'
import BookingLine from './BookingLine.vue'
import MapsButton from './MapsButton.vue'
import TodaySheet from './TodaySheet.vue'

defineProps<{ stop: StopCard; slug: string }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <TodaySheet :title="stop.name" @close="emit('close')">
    <p class="today-sheet__time">
      {{ stop.start ?? 'Any time' }}
      <template v-if="stop.end">to {{ stop.end }}</template>
    </p>
    <p v-if="stop.place.text" class="today-place">
      <bdi>{{ stop.place.text }}</bdi>
    </p>
    <p v-else-if="!stop.place.saved" class="today-place">No place saved.</p>
    <BookingLine v-if="stop.booking" :booking="stop.booking" :slug="slug" />
    <div class="today-actions"><MapsButton :stop="stop" /></div>
  </TodaySheet>
</template>
