<script setup lang="ts">
defineProps<{ tripId: string }>()
const emit = defineEmits<{ 'setup-clicked': [] }>()
</script>

<template>
  <div class="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 shadow-sm text-center">
    <span class="text-5xl" aria-hidden="true">💰</span>
    <h2 class="mt-4 text-xl font-semibold text-slate-900">No budget set up yet</h2>
    <p class="mt-2 max-w-xs text-sm text-slate-600">
      Track your spending by setting up a budget for this trip.
    </p>
    <button
      type="button"
      class="mt-6 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
      @click="emit('setup-clicked')"
    >
      Set up budget
    </button>
  </div>
</template>
