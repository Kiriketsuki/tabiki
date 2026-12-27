<script setup lang="ts">
import type { PersistedBooking } from '@/domains/booking/models/persisted'

defineProps<{ booking: PersistedBooking }>()
</script>

<template>
  <span class="booking-code">
    <span v-if="booking.confirmation_code" class="booking-code__value">
      {{ booking.confirmation_code }}
    </span>
    <template v-else>
      {{ booking['has_code'] === true ? 'Code not shared.' : 'No code saved.' }}
    </template>
  </span>
</template>

<style scoped>
.booking-code__value {
  font-family: var(--font-mono);
  user-select: all;
}
</style>
