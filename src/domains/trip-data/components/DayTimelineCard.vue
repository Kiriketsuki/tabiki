<script setup lang="ts">
import { computed } from 'vue'
import type { Day } from '@/lib/trkip-format'
import { dayWords } from '@/domains/itinerary/utils/date-words'
import { toCurrencyCode } from '@/shared/currency-options'
import { costAmountText } from '@/shared/stop-cost'
import FieldIcon from '@/shared/ui/FieldIcon.vue'

interface Props {
  day: Day
  hasWarnings?: boolean
  isOpen?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ toggle: [] }>()

const date = computed(() => dayWords(props.day.date))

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
  <!-- The shared row, with a first word for a screen reader. -->
  <button
    type="button"
    class="paper-row"
    :aria-expanded="isOpen"
    @click="emit('toggle')"
  >
    <span>
      <span class="sr-only">{{ isOpen ? 'Close' : 'Open' }}</span>
      <strong>Day {{ day.day_number }}</strong>
      <small v-if="date">{{ date }}</small>
    </span>
    <bdi dir="auto" class="tabiki-hand">{{ day.title }}</bdi>
    <small class="paper-meta">
      <span>{{ itemCount }} stop{{ itemCount === 1 ? '' : 's' }}</span>
      <span v-if="totalCost">{{ totalCost }}</span>
      <span v-if="hasWarnings">to check</span>
    </small>
    <FieldIcon name="next" />
  </button>
</template>
