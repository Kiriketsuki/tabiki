<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, onMounted, watch } from 'vue'
import { useBudgetStore } from '@/domains/budget/stores/budget-store'
import { BUDGET_CATEGORIES } from '@/domains/budget/models/budget-types'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import { BUDGET_CATEGORY_WORDS } from '@/domains/budget/budget-words'
import { formatMoney } from '@/domains/budget/format-money'
import { PaperMessage, PaperSheet } from '@/shared/ui/paper'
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

// ─── Donut chart ──────────────────────────────────────────────────────────────

// Locked accent palette — notebook categories mapped to design tokens
const CATEGORY_COLOR_VARS: Record<BudgetCategory, string> = {
  flights: 'var(--compass)',
  hotels: 'var(--plan-ink)',
  food: 'var(--leather)',
  activities: 'var(--trail)',
  misc: 'var(--pencil)',
}

function polarToCartesian(cx: number, cy: number, r: number, angle: number) {
  const rad = ((angle - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polarToCartesian(cx, cy, r, endAngle)
  const end = polarToCartesian(cx, cy, r, startAngle)
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1'
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`
}

interface DonutArc {
  category: BudgetCategory
  path: string
  colorVar: string
}

const donutArcs = computed<DonutArc[]>(() => {
  const summary = budgetStore.summary
  if (!summary) return []

  const total = BUDGET_CATEGORIES.reduce(
    (sum, cat) => sum + (summary.allocated[cat] ?? 0),
    0,
  )
  if (total === 0) return []

  const arcs: DonutArc[] = []
  let currentAngle = 0

  for (const cat of BUDGET_CATEGORIES) {
    const allocated = summary.allocated[cat] ?? 0
    if (allocated <= 0) continue

    const sweep = (allocated / total) * 360
    const startAngle = currentAngle
    const endAngle = currentAngle + sweep

    const safeEnd = sweep >= 360 ? endAngle - 0.001 : endAngle

    arcs.push({
      category: cat,
      colorVar: CATEGORY_COLOR_VARS[cat],
      path: describeArc(50, 50, 45, startAngle, safeEnd),
    })

    currentAngle += sweep
  }

  return arcs
})

const hasAllocations = computed(() => donutArcs.value.length > 0)

const money = (amount: number) =>
  formatMoney(amount, budgetStore.summary?.homeCurrency ?? '')

// ─── Stats ────────────────────────────────────────────────────────────────────

const overBudgetCategories = computed(() => {
  const summary = budgetStore.summary
  if (!summary) return []
  return BUDGET_CATEGORIES.filter(
    (cat) => (summary.actual[cat] ?? 0) > (summary.allocated[cat] ?? 0),
  )
})

const isOverBudget = computed(() => overBudgetCategories.value.length > 0)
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
            {{
              money(budgetStore.summary.total - budgetStore.summary.remaining)
            }}
          </dd>
        </div>
        <div>
          <dt>Left</dt>
          <dd :class="{ 'budget-over': budgetStore.summary.remaining < 0 }">
            {{ money(budgetStore.summary.remaining) }}
          </dd>
        </div>
      </dl>

      <dl class="budget-plan">
        <div>
          <dt>Budget</dt>
          <dd>{{ money(budgetStore.summary.total) }}</dd>
        </div>
        <div>
          <dt>Planned for each day, without flights and hotels</dt>
          <dd>{{ money(budgetStore.summary.dailyBurnRate) }}</dd>
        </div>
      </dl>

      <p v-if="isOverBudget" class="budget-over">
        <FieldIcon name="warning" />
        You planned less than you spent. Look at the red lines.
      </p>

      <RateNotes :summary="budgetStore.summary" />

      <table class="budget-table">
        <thead>
          <tr>
            <th>Category</th>
            <th>Planned</th>
            <th>Spent</th>
            <th>Left</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="cat in BUDGET_CATEGORIES"
            :key="cat"
            :class="{ 'budget-over': overBudgetCategories.includes(cat) }"
          >
            <td>
              <span
                class="budget-dot"
                :style="{ backgroundColor: CATEGORY_COLOR_VARS[cat] }"
              />
              {{ BUDGET_CATEGORY_WORDS[cat] }}
            </td>
            <td>{{ money(budgetStore.summary.allocated[cat] ?? 0) }}</td>
            <td>{{ money(budgetStore.summary.actual[cat] ?? 0) }}</td>
            <td>
              {{
                money(
                  (budgetStore.summary.allocated[cat] ?? 0) -
                    (budgetStore.summary.actual[cat] ?? 0),
                )
              }}
            </td>
          </tr>
        </tbody>
      </table>

      <!-- The radius of 45 and half the line of 17 reach 3.5 beyond 0 and 100. -->
      <svg viewBox="-3.5 -3.5 107 107" class="budget-ring" aria-hidden="true">
        <circle cx="50" cy="50" r="45" fill="none" stroke-width="17" />
        <path
          v-for="arc in donutArcs"
          :key="arc.category"
          :d="arc.path"
          fill="none"
          :style="{ stroke: arc.colorVar }"
          stroke-width="17"
          stroke-linecap="butt"
        />
        <text v-if="!hasAllocations" x="50" y="54" text-anchor="middle">
          Nothing planned yet
        </text>
      </svg>
    </template>
  </PaperSheet>
</template>

<style scoped>
.budget {
  padding-block: var(--paper-gap) var(--paper-section);
}

.budget-first,
.budget-plan {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(calc(var(--paper-hit) * 3), 1fr)
  );
  align-items: end;
  gap: var(--paper-gap);
}

/* Each large sum has its own line, so it stays beside its own word. */
.budget-first {
  grid-template-columns: minmax(0, 1fr);
}

.budget-first > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  column-gap: var(--paper-gap);
}

.budget-first dd {
  font: var(--paper-title);
  overflow-wrap: anywhere;
}

dt {
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.budget-plan dd {
  font-weight: 700;
}

.budget-over {
  color: var(--paper-pen);
}

.budget-table {
  inline-size: 100%;
  border-collapse: collapse;
  border-block-start: var(--paper-fold);
  font: var(--paper-small);
}

th,
td {
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block: var(--paper-gap);
  padding-inline-start: var(--paper-unit);
  text-align: end;
}

th:first-child,
td:first-child {
  padding-inline-start: 0;
  text-align: start;
}

.budget-dot {
  display: inline-block;
  inline-size: var(--paper-gap);
  block-size: var(--paper-gap);
  border-radius: 50%;
}

.budget-ring {
  inline-size: calc(var(--paper-hit) * 3);
  block-size: calc(var(--paper-hit) * 3);
  margin-inline: auto;
}

.budget-ring circle {
  stroke: var(--paper-rule);
}

.budget-ring text {
  fill: var(--paper-quiet);
  font: var(--paper-small);
}
</style>
