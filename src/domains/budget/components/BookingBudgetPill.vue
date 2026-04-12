<script setup lang="ts">
import { ref } from 'vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { BudgetSummary } from '@/domains/budget/models/persisted'
import { inferCategoryFromBookingType } from '@/domains/budget/models/budget-types'

const props = defineProps<{
  booking: PersistedBooking
  summary: BudgetSummary | null
}>()

const expanded = ref(false)

function getRemaining(): { value: number; category: string; currency: string } | null {
  if (!props.summary) return null
  if (props.summary.skippedBookingIds.includes(props.booking.id)) return null

  const cat = inferCategoryFromBookingType(props.booking.type)
  const allocated = props.summary.allocated[cat] ?? 0
  const actual = props.summary.actual[cat] ?? 0
  const remaining = allocated - actual

  return { value: remaining, category: cat, currency: props.summary.homeCurrency }
}

function getProgressPercent(): number {
  if (!props.summary) return 0
  const cat = inferCategoryFromBookingType(props.booking.type)
  const allocated = props.summary.allocated[cat] ?? 0
  const actual = props.summary.actual[cat] ?? 0
  if (allocated === 0) return actual > 0 ? 100 : 0
  return Math.min(Math.round((actual / allocated) * 100), 100)
}

function formatAmount(val: number, currency: string): string {
  return `${currency} ${Math.abs(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
</script>

<template>
  <div v-if="getRemaining() !== null" class="mt-3">
    <!-- Collapsed pill -->
    <button
      v-if="!expanded"
      type="button"
      class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors"
      :class="
        getRemaining()!.value >= 0
          ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
          : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
      "
      @click="expanded = true"
    >
      <span v-if="getRemaining()!.value >= 0">
        {{ formatAmount(getRemaining()!.value, getRemaining()!.currency) }} left in {{ getRemaining()!.category }}
      </span>
      <span v-else>
        {{ formatAmount(Math.abs(getRemaining()!.value), getRemaining()!.currency) }} over {{ getRemaining()!.category }} budget
      </span>
      <svg class="h-3 w-3" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
        <path d="M6 8L2 4h8L6 8z" />
      </svg>
    </button>

    <!-- Expanded state -->
    <div
      v-else
      class="rounded-xl border p-3 text-xs"
      :class="
        getRemaining()!.value >= 0
          ? 'border-emerald-200 bg-emerald-50'
          : 'border-rose-200 bg-rose-50'
      "
    >
      <!-- Progress bar -->
      <div class="mb-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          class="h-full rounded-full transition-all"
          :class="getRemaining()!.value >= 0 ? 'bg-emerald-500' : 'bg-rose-500'"
          :style="{ width: `${getProgressPercent()}%` }"
        />
      </div>

      <!-- Detail text -->
      <div class="flex items-center justify-between">
        <span
          :class="getRemaining()!.value >= 0 ? 'text-emerald-700' : 'text-rose-700'"
        >
          <span v-if="getRemaining()!.value >= 0">
            {{ formatAmount(getRemaining()!.value, getRemaining()!.currency) }} remaining in {{ getRemaining()!.category }}
          </span>
          <span v-else>
            {{ formatAmount(Math.abs(getRemaining()!.value), getRemaining()!.currency) }} over {{ getRemaining()!.category }} budget
          </span>
        </span>
        <button
          type="button"
          class="ml-3 text-slate-500 hover:text-slate-700"
          @click="expanded = false"
        >
          ✕
        </button>
      </div>
    </div>
  </div>
</template>
