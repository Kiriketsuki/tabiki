<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, onMounted, watch } from 'vue'
import { useBudgetStore } from '@/domains/budget/stores/budget-store'
import { BUDGET_CATEGORIES } from '@/domains/budget/models/budget-types'
import { BUDGET_CATEGORY_WORDS } from '@/domains/budget/budget-words'
import { amountWords, currencyMark } from '@/shared/price-words'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { PaperButton, PaperMessage, PaperSheet } from '@/shared/ui/paper'
import EmptyBudgetState from './EmptyBudgetState.vue'
import RateNotes from './RateNotes.vue'

const props = defineProps<{ tripId: string }>()

const emit = defineEmits<{ 'setup-clicked': [] }>()

const budgetStore = useBudgetStore()

async function openBudget(tripId: string): Promise<void> {
  await budgetStore.loadForTrip(tripId)
  // The budget is on the screen now. New rates change the sums later.
  await budgetStore.updateRates(tripId)
}

onMounted(() => openBudget(props.tripId))
watch(() => props.tripId, openBudget)

// ─── Figures ─────────────────────────────────────────────────────────────────

const readOnly = useTripReadOnly()
const currency = computed(() => budgetStore.summary?.homeCurrency ?? '')
const mark = computed(() => currencyMark(currency.value))
const plain = (amount: number) => amountWords(amount, currency.value)

/** A sum below zero says so in a word. */
const large = (amount: number) =>
  `${mark.value.isSign ? mark.value.text : ''}${plain(Math.abs(amount))}${amount < 0 ? ' over' : ''}`

/** One row for each category, with the part of its scale bar that is full. */
const rows = computed(() => {
  const summary = budgetStore.summary
  if (!summary) return []
  return BUDGET_CATEGORIES.map((category) => {
    const planned = summary.allocated[category] ?? 0
    const spent = summary.actual[category] ?? 0
    const over = spent > planned
    const share = planned > 0 ? Math.min(spent / planned, 1) : over ? 1 : 0
    return {
      category,
      name: BUDGET_CATEGORY_WORDS[category],
      balance: `${plain(Math.abs(planned - spent))} ${over ? 'over' : 'left'}`,
      detail: `Spent ${plain(spent)}, planned ${plain(planned)}`,
      share: Math.round(share * 100),
      over,
    }
  })
})

const overBudgetCategories = computed(() => {
  const summary = budgetStore.summary
  if (!summary) return []
  return BUDGET_CATEGORIES.filter(
    (cat) => (summary.actual[cat] ?? 0) > (summary.allocated[cat] ?? 0),
  )
})

/** For example "Flights and hotels cost more than you planned." */
const overWords = computed(() => {
  const names = overBudgetCategories.value.map(
    (cat) => BUDGET_CATEGORY_WORDS[cat],
  )
  if (names.length === 0) return ''
  const [first, ...rest] = names
  const all = [first, ...rest.map((name) => name.toLowerCase())]
  const last = all.pop()
  const list = all.length > 0 ? `${all.join(', ')} and ${last}` : last
  const single = names.length === 1 && ['Food', 'Other'].includes(first)
  return `${list} ${single ? 'costs' : 'cost'} more than you planned.`
})
</script>

<template>
  <PaperSheet class="budget">
    <PaperMessage v-if="budgetStore.loading" kind="status">
      Opening the budget…
    </PaperMessage>

    <PaperMessage v-else-if="budgetStore.error" kind="alert">
      {{ budgetStore.error }}
    </PaperMessage>

    <EmptyBudgetState
      v-else-if="!budgetStore.plan"
      :trip-id="tripId"
      @setup-clicked="emit('setup-clicked')"
    />

    <template v-else-if="budgetStore.summary">
      <dl class="budget-first">
        <div>
          <dt>Spent</dt>
          <dd data-testid="budget-booked">
            <small v-if="!mark.isSign">{{ mark.text }}</small>
            {{
              large(budgetStore.summary.total - budgetStore.summary.remaining)
            }}
          </dd>
        </div>
        <div>
          <dt>Left</dt>
          <dd :class="{ 'budget-over': budgetStore.summary.remaining < 0 }">
            <small v-if="!mark.isSign">{{ mark.text }}</small>
            {{ large(budgetStore.summary.remaining) }}
          </dd>
        </div>
      </dl>

      <div class="budget-plan">
        <dl>
          <div>
            <dt>Budget</dt>
            <dd>{{ plain(budgetStore.summary.total) }}</dd>
          </div>
          <div>
            <dt>Planned for each day, without flights and hotels</dt>
            <dd>{{ plain(Math.round(budgetStore.summary.dailyBurnRate)) }}</dd>
          </div>
        </dl>
        <PaperButton v-if="!readOnly" @click="emit('setup-clicked')">
          Change
        </PaperButton>
      </div>

      <p v-if="overWords" class="budget-over">
        <FieldIcon name="warning" />
        {{ overWords }}
      </p>

      <RateNotes :summary="budgetStore.summary" part="skipped" />

      <ul class="budget-rows">
        <li
          v-for="row in rows"
          :key="row.category"
          class="budget-row"
          :class="{ 'budget-over': row.over }"
        >
          <div class="budget-row__head">
            <span>{{ row.name }}</span>
            <strong>{{ row.balance }}</strong>
          </div>
          <!-- The scale of a map: the frame is the plan, the fill is spent. -->
          <div class="budget-scale" aria-hidden="true">
            <span :style="{ inlineSize: row.share + '%' }" />
          </div>
          <small>{{ row.detail }}</small>
        </li>
      </ul>

      <RateNotes :summary="budgetStore.summary" part="age" />
    </template>
  </PaperSheet>
</template>

<style scoped>
.budget {
  padding-block: var(--paper-gap) var(--paper-section);
}

/* Each word stands above its sum. A sum that needs its own line starts at the
   margin, below the first one. */
.budget-first {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--paper-gap);
}

.budget-first dd {
  font: var(--paper-title);
}

/* A small currency leaves the line to the two sums. */
.budget-first small {
  font: var(--paper-text);
}

dt,
.budget-row small {
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.budget-plan {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--paper-gap);
}

.budget-plan dl {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-unit) var(--paper-section);
  min-inline-size: 0;
}

/* The word of the button never breaks. */
.budget-plan > button {
  flex: none;
}

.budget-plan dd {
  font-weight: 700;
}

.budget-over,
.budget-row.budget-over strong {
  color: var(--paper-pen);
}

.budget-rows {
  border-block-start: var(--paper-fold);
  list-style: none;
}

.budget-row {
  display: grid;
  gap: var(--paper-unit);
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block: var(--paper-gap);
}

.budget-row.budget-over {
  color: inherit;
}

.budget-row__head {
  display: flex;
  justify-content: space-between;
  gap: var(--paper-gap);
}

.budget-scale {
  display: flex;
  block-size: var(--paper-gap);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
}

.budget-scale > span {
  background: var(--paper-quiet);
}

.budget-over .budget-scale {
  border-color: var(--paper-pen);
}

.budget-over .budget-scale > span {
  background: var(--paper-pen);
}
</style>
