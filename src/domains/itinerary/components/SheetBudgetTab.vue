<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, ref } from 'vue'
import BudgetDashboard from '@/domains/budget/components/BudgetDashboard.vue'
import BudgetSetupForm from '@/domains/budget/components/BudgetSetupForm.vue'

export interface BudgetCategory {
  key: string
  label: string
  spent: number
  limit?: number
  color?: string // token var name, e.g. 'var(--color-accent-info)'
}

interface Props {
  spent: number
  limit?: number
  currency?: string
  categories?: ReadonlyArray<BudgetCategory>
  tripId?: string
}

const props = withDefaults(defineProps<Props>(), {
  limit: 0,
  currency: 'USD',
  categories: () => [] as ReadonlyArray<BudgetCategory>,
  tripId: undefined,
})

const showSetupForm = ref(false)

const totalForRatio = computed(() => {
  if (props.limit && props.limit > 0) return props.limit
  const sum = props.categories.reduce((acc, c) => acc + c.spent, 0)
  return sum > 0 ? sum : 1
})

const percentOfLimit = computed(() => {
  if (!props.limit || props.limit <= 0) return null
  return Math.min(100, Math.round((props.spent / props.limit) * 100))
})

const overLimit = computed(() =>
  props.limit ? props.spent > props.limit : false,
)

const formatMoney = (value: number): string => {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: props.currency,
      maximumFractionDigits: 0,
    }).format(value)
  } catch {
    return `${props.currency} ${Math.round(value)}`
  }
}

const catSpentTotal = computed(() =>
  props.categories.reduce((acc, c) => acc + c.spent, 0),
)

const categoryRows = computed(() =>
  props.categories.map((cat) => {
    const denom =
      props.limit && props.limit > 0 ? props.limit : catSpentTotal.value || 1
    const share = Math.min(100, Math.round((cat.spent / denom) * 100))
    return {
      ...cat,
      share,
      overLimit: cat.limit != null && cat.spent > cat.limit,
      color: cat.color ?? 'var(--color-accent-primary)',
    }
  }),
)

const headProgressColor = computed(() =>
  overLimit.value
    ? 'var(--color-accent-danger)'
    : 'var(--color-accent-primary)',
)
</script>

<template>
  <BudgetSetupForm
    v-if="tripId && showSetupForm"
    :trip-id="tripId"
    :home-currency="currency"
    @saved="showSetupForm = false"
    @cancel="showSetupForm = false"
  />
  <BudgetDashboard
    v-else-if="tripId"
    class="p-3"
    :trip-id="tripId"
    @setup-clicked="showSetupForm = true"
  />
  <section v-else class="budget-tab" aria-label="Budget">
    <header class="budget-tab__head">
      <h2 class="budget-tab__title"><FieldIcon name="budget" /> Budget</h2>
      <div class="budget-tab__headline">
        <span class="budget-tab__spent mono">{{ formatMoney(spent) }}</span>
        <span v-if="limit" class="budget-tab__limit mono"
          >/ {{ formatMoney(limit) }}</span
        >
        <span v-if="percentOfLimit != null" class="budget-tab__pct mono">
          · {{ percentOfLimit }}%
        </span>
      </div>
    </header>

    <div
      class="budget-tab__bar"
      role="progressbar"
      :aria-valuenow="spent"
      :aria-valuemin="0"
      :aria-valuemax="limit || catSpentTotal || 0"
      :aria-label="`Total spent ${formatMoney(spent)}${limit ? ` of ${formatMoney(limit)}` : ''}`"
    >
      <div
        class="budget-tab__bar-fill"
        :style="{
          width: `${percentOfLimit ?? Math.min(100, Math.round((spent / totalForRatio) * 100))}%`,
          background: headProgressColor,
        }"
      />
    </div>
    <p v-if="overLimit" class="budget-tab__warn">
      Over limit by {{ formatMoney(spent - limit) }}
    </p>

    <div class="budget-tab__break">
      <h3 class="budget-tab__break-title">By category</h3>
      <p v-if="!categoryRows.length" class="budget-tab__empty">
        No category breakdown yet — add costs to items or bookings.
      </p>
      <ul v-else class="budget-tab__cats">
        <li v-for="cat in categoryRows" :key="cat.key" class="budget-tab__cat">
          <div class="budget-tab__cat-head">
            <span
              class="budget-tab__cat-dot"
              :style="{ background: cat.color }"
            />
            <span class="budget-tab__cat-label">{{ cat.label }}</span>
            <span class="budget-tab__cat-amount mono">
              {{ formatMoney(cat.spent) }}
              <template v-if="cat.limit != null">
                <span class="budget-tab__cat-limit"
                  >/ {{ formatMoney(cat.limit) }}</span
                >
              </template>
            </span>
          </div>
          <div
            class="budget-tab__cat-bar"
            role="progressbar"
            :aria-valuenow="cat.spent"
            :aria-valuemin="0"
            :aria-valuemax="cat.limit ?? totalForRatio"
          >
            <div
              class="budget-tab__cat-fill"
              :style="{
                width: `${cat.share}%`,
                background: cat.overLimit
                  ? 'var(--color-accent-danger)'
                  : cat.color,
              }"
            />
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.budget-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  color: var(--color-ink);
  font-family: var(--font-body);
}

.budget-tab__head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px dashed var(--color-rule);
}

.budget-tab__title {
  font-family: var(--font-display);
  font-size: var(--text-xl);
  margin: 0;
}

.budget-tab__headline {
  display: inline-flex;
  gap: 6px;
  align-items: baseline;
}

.budget-tab__spent {
  font-family: var(--font-mono);
  font-size: var(--text-lg);
  color: var(--color-ink);
}

.budget-tab__limit {
  font-family: var(--font-mono);
  color: var(--color-ink-dim);
  font-size: var(--text-sm);
}

.budget-tab__pct {
  font-family: var(--font-mono);
  color: var(--color-pencil);
  font-size: var(--text-sm);
}

.budget-tab__bar {
  height: 8px;
  border: 1px solid var(--color-rule);
  background: var(--color-surface);
  border-radius: var(--radius-stamp);
  overflow: hidden;
}

.budget-tab__bar-fill {
  height: 100%;
  transition: width var(--motion-panel) var(--ease-linear);
}

.budget-tab__warn {
  margin: 0;
  color: var(--color-accent-danger);
  font-size: var(--text-sm);
}

.budget-tab__break-title {
  font-family: var(--font-display);
  font-size: var(--text-base);
  margin: 0 0 8px;
  color: var(--color-ink);
}

.budget-tab__cats {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.budget-tab__cat-head {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 8px;
  align-items: baseline;
  margin-bottom: 4px;
}

.budget-tab__cat-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}

.budget-tab__cat-label {
  font-size: var(--text-sm);
  color: var(--color-ink);
}

.budget-tab__cat-amount {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-ink);
}

.budget-tab__cat-limit {
  color: var(--color-ink-dim);
  font-size: var(--text-xs);
}

.budget-tab__cat-bar {
  height: 4px;
  background: var(--color-surface);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-stamp);
  overflow: hidden;
}

.budget-tab__cat-fill {
  height: 100%;
  transition: width var(--motion-panel) var(--ease-linear);
}

.budget-tab__empty {
  color: var(--color-ink-dim);
  font-size: var(--text-sm);
  padding: 12px;
  border: 1px dashed var(--color-rule);
  border-radius: var(--radius-card);
  text-align: center;
}

.mono {
  font-family: var(--font-mono);
}
</style>
