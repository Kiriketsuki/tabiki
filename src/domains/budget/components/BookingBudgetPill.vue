<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'
import type { BudgetSummary } from '@/domains/budget/models/persisted'
import { inferCategoryFromBookingType } from '@/domains/budget/models/budget-types'
import { BUDGET_CATEGORY_WORDS } from '@/domains/budget/budget-words'
import { formatMoney } from '@/domains/budget/format-money'

const props = defineProps<{
  booking: PersistedBooking
  summary: BudgetSummary | null
}>()

const expanded = ref(false)

function getRemaining(): {
  value: number
  category: string
  currency: string
} | null {
  if (!props.summary) return null
  if (props.summary.skippedBookingIds.includes(props.booking.id)) return null

  const cat = inferCategoryFromBookingType(props.booking.type)
  const allocated = props.summary.allocated[cat] ?? 0
  const actual = props.summary.actual[cat] ?? 0
  const remaining = allocated - actual

  return {
    value: remaining,
    category: BUDGET_CATEGORY_WORDS[cat],
    currency: props.summary.homeCurrency,
  }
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
  return formatMoney(Math.abs(val), currency)
}
</script>

<template>
  <div v-if="getRemaining() !== null" class="mt-3">
    <!-- Collapsed pill -->
    <button
      v-if="!expanded"
      type="button"
      class="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium transition-colors"
      :style="{
        borderRadius: 'var(--radius-pill)',
        border: `1px solid ${getRemaining()!.value >= 0 ? 'var(--color-accent-success)' : 'var(--color-accent-danger)'}`,
        background: 'var(--color-surface)',
        color:
          getRemaining()!.value >= 0
            ? 'var(--color-accent-success)'
            : 'var(--color-accent-danger)',
      }"
      @click="expanded = true"
    >
      <span>{{ getRemaining()!.category }}:</span>
      <span v-if="getRemaining()!.value >= 0">
        <span style="font-family: var(--font-mono)">
          {{ formatAmount(getRemaining()!.value, getRemaining()!.currency) }}
        </span>
        left
      </span>
      <span v-else>
        <span style="font-family: var(--font-mono)">
          {{
            formatAmount(
              Math.abs(getRemaining()!.value),
              getRemaining()!.currency,
            )
          }}
        </span>
        too much
      </span>
      <FieldIcon name="down" class="h-3 w-3" />
    </button>

    <!-- Expanded state -->
    <div
      v-else
      class="p-3 text-xs"
      :style="{
        borderRadius: 'var(--radius-card)',
        border: `1px solid ${getRemaining()!.value >= 0 ? 'var(--color-accent-success)' : 'var(--color-accent-danger)'}`,
        background: 'var(--color-surface)',
      }"
    >
      <!-- Progress bar -->
      <div
        class="mb-2 h-2 w-full overflow-hidden"
        style="
          border-radius: var(--radius-pill);
          background: var(--color-border);
        "
      >
        <div
          class="h-full transition-all"
          :style="{
            width: `${getProgressPercent()}%`,
            background:
              getRemaining()!.value >= 0
                ? 'var(--color-accent-success)'
                : 'var(--color-accent-danger)',
            borderRadius: 'var(--radius-pill)',
          }"
        />
      </div>

      <!-- Detail text -->
      <div class="flex items-center justify-between">
        <span
          :style="{
            color:
              getRemaining()!.value >= 0
                ? 'var(--color-accent-success)'
                : 'var(--color-accent-danger)',
          }"
        >
          {{ getRemaining()!.category }}:
          <span v-if="getRemaining()!.value >= 0">
            <span style="font-family: var(--font-mono)">
              {{
                formatAmount(getRemaining()!.value, getRemaining()!.currency)
              }}
            </span>
            left
          </span>
          <span v-else>
            <span style="font-family: var(--font-mono)">
              {{
                formatAmount(
                  Math.abs(getRemaining()!.value),
                  getRemaining()!.currency,
                )
              }}
            </span>
            too much
          </span>
        </span>
        <button
          type="button"
          class="ml-3 flex h-11 w-11 shrink-0 items-center justify-center"
          style="color: var(--color-ink-dim)"
          aria-label="Close budget details"
          @click="expanded = false"
        >
          <FieldIcon name="close" />
        </button>
      </div>
    </div>
  </div>
</template>
