<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'
import type { Day } from '@/lib/trkip-format'
import { toCurrencyCode } from '@/shared/currency-options'
import { costAmountText } from '@/shared/stop-cost'

interface Props {
  day: Day
  hasWarnings?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ expand: [] }>()

const formattedDate = computed(() => {
  if (!props.day.date) return `Day ${props.day.day_number}`
  const d = new Date(props.day.date + 'T00:00:00')
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
})

const title = computed(() => props.day.title ?? `Day ${props.day.day_number}`)

const itemCount = computed(() => props.day.items.length)

const totalCost = computed(() => {
  const items = props.day.items
  if (items.length === 0) return null

  const byCurrency = new Map<string, number>()
  for (const item of items) {
    if (item.cost) {
      const cur = toCurrencyCode(item.cost.currency)
      byCurrency.set(cur, (byCurrency.get(cur) ?? 0) + item.cost.amount)
    }
  }
  if (byCurrency.size === 0) return null

  return Array.from(byCurrency.entries())
    .map(
      ([currency, amount]) =>
        `${currency} ${costAmountText({ amount, currency })}`,
    )
    .join(' + ')
})
</script>

<template>
  <div
    class="flex cursor-pointer items-center gap-[var(--space-3)] rounded-[var(--radius-card)] bg-[var(--color-surface)] px-[var(--space-4)] py-[var(--space-3)] shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-md)]"
    :style="{
      border: `1px solid ${hasWarnings ? 'var(--color-accent-danger)' : 'var(--color-border)'}`,
    }"
    role="button"
    tabindex="0"
    @click="emit('expand')"
    @keydown.enter="emit('expand')"
    @keydown.space.prevent="emit('expand')"
  >
    <span class="sr-only">Open</span>
    <!-- Date + title -->
    <div class="min-w-0 flex-1">
      <div
        class="truncate text-[length:var(--text-lg)] text-[var(--color-ink)]"
        :style="{ fontFamily: 'var(--font-display)' }"
      >
        {{ title }}
      </div>
      <div
        class="mt-0.5 flex flex-wrap items-center gap-[var(--space-2)] text-[length:var(--text-sm)] text-[var(--color-ink-dim)]"
        :style="{ fontFamily: 'var(--font-body)' }"
      >
        <span>{{ formattedDate }}</span>
        <span
          class="rounded-[var(--radius-full)] bg-[color-mix(in_oklch,var(--color-accent-primary)_15%,transparent)] px-[var(--space-2)] py-px text-[length:var(--text-xs)] text-[var(--color-accent-primary)]"
        >
          {{ itemCount }} stop{{ itemCount === 1 ? '' : 's' }}
        </span>
        <span v-if="totalCost" class="text-[length:var(--text-xs)]">{{
          totalCost
        }}</span>
      </div>
    </div>

    <!-- Chevron -->
    <span class="shrink-0 text-[var(--color-ink-dim)]" aria-hidden="true"
      ><FieldIcon name="next"
    /></span>
  </div>
</template>
