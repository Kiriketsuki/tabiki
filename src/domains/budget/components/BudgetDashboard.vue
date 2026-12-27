<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, onMounted, watch } from 'vue'
import { useBudgetStore } from '@/domains/budget/stores/budget-store'
import { BUDGET_CATEGORIES } from '@/domains/budget/models/budget-types'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import EmptyBudgetState from './EmptyBudgetState.vue'
import StaleRateBadge from './StaleRateBadge.vue'

const props = defineProps<{ tripId: string }>()

const emit = defineEmits<{ 'setup-clicked': [] }>()

const budgetStore = useBudgetStore()

onMounted(() => budgetStore.loadForTrip(props.tripId))
watch(
  () => props.tripId,
  (id) => budgetStore.loadForTrip(id),
)

// ─── Donut chart ──────────────────────────────────────────────────────────────

// Locked accent palette — notebook categories mapped to design tokens
const CATEGORY_COLOR_VARS: Record<BudgetCategory, string> = {
  flights: 'var(--compass)',
  hotels: 'var(--plan-ink)',
  food: 'var(--leather)',
  activities: 'var(--trail)',
  misc: 'var(--pencil)',
}

const CATEGORY_LABELS: Record<BudgetCategory, string> = {
  flights: 'Flights',
  hotels: 'Hotels',
  food: 'Food & Dining',
  activities: 'Activities',
  misc: 'Miscellaneous',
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

// ─── Stats ────────────────────────────────────────────────────────────────────

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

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
  <div>
    <!-- Loading skeleton -->
    <div v-if="budgetStore.loading" class="space-y-4">
      <div
        class="h-6 w-1/3 animate-pulse"
        style="
          background: var(--color-border);
          border-radius: var(--radius-paper);
        "
      />
      <div
        class="h-48 animate-pulse"
        style="
          background: var(--color-border);
          border-radius: var(--radius-card);
        "
      />
    </div>

    <!-- Error state -->
    <div
      v-else-if="budgetStore.error"
      class="p-6 text-sm"
      style="
        border-radius: var(--radius-card);
        border: 1px solid var(--color-accent-danger);
        background: var(--color-surface);
        color: var(--color-accent-danger);
      "
    >
      {{ budgetStore.error }}
    </div>

    <!-- Empty state -->
    <EmptyBudgetState
      v-else-if="!budgetStore.plan"
      :trip-id="tripId"
      @setup-clicked="emit('setup-clicked')"
    />

    <!-- Dashboard -->
    <div v-else class="space-y-4">
      <!-- Over-budget banner -->
      <div
        v-if="isOverBudget"
        class="flex items-center gap-2 px-4 py-3 text-sm font-medium"
        style="
          border-radius: var(--radius-paper);
          border: 1px solid var(--color-accent-danger);
          background: var(--color-surface);
          color: var(--color-accent-danger);
        "
      >
        <span aria-hidden="true"><FieldIcon name="warning" /></span>
        One or more categories are over budget.
      </div>

      <!-- Skipped bookings warning -->
      <div
        v-if="
          budgetStore.summary &&
          budgetStore.summary.skippedBookingIds.length > 0
        "
        class="flex items-center gap-2 px-4 py-3 text-sm"
        style="
          border-radius: var(--radius-paper);
          border: 1px solid var(--color-accent-info);
          background: var(--color-surface);
          color: var(--color-accent-info);
        "
      >
        <span aria-hidden="true"><FieldIcon name="warning" /></span>
        {{ budgetStore.summary.skippedBookingIds.length }}
        booking{{
          budgetStore.summary.skippedBookingIds.length !== 1 ? 's' : ''
        }}
        excluded — no exchange rate available.
      </div>

      <!-- Main layout: donut + stats -->
      <div
        class="p-6"
        style="
          border-radius: var(--radius-card);
          border: 1px solid var(--color-border);
          background: var(--color-surface);
          box-shadow: var(--shadow-sm);
        "
      >
        <div class="flex flex-col gap-8 md:flex-row">
          <!-- Left: donut chart -->
          <div class="flex flex-col items-center gap-4 md:w-56 md:shrink-0">
            <svg viewBox="0 0 100 100" class="h-48 w-48" aria-hidden="true">
              <!-- Background circle -->
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                :style="{ stroke: 'var(--color-border)' }"
                stroke-width="17"
              />

              <!-- Donut arcs -->
              <template v-if="hasAllocations">
                <path
                  v-for="arc in donutArcs"
                  :key="arc.category"
                  :d="arc.path"
                  fill="none"
                  :style="{ stroke: arc.colorVar }"
                  stroke-width="17"
                  stroke-linecap="butt"
                />
              </template>

              <!-- No allocations label -->
              <template v-else>
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="none"
                  :style="{ stroke: 'var(--color-border)' }"
                  stroke-width="17"
                />
                <text
                  x="50"
                  y="54"
                  text-anchor="middle"
                  class="text-xs"
                  :style="{ fill: 'var(--color-pencil)' }"
                  font-size="7"
                  font-family="Source Sans 3, sans-serif"
                >
                  No allocations
                </text>
              </template>
            </svg>

            <!-- Legend -->
            <ul
              class="w-full space-y-1.5 text-xs"
              style="color: var(--color-ink-dim)"
            >
              <li
                v-for="cat in BUDGET_CATEGORIES"
                :key="cat"
                class="flex items-center gap-2"
              >
                <span
                  class="h-2.5 w-2.5 shrink-0 rounded-full"
                  :style="{ backgroundColor: CATEGORY_COLOR_VARS[cat] }"
                />
                <span class="flex-1">{{ CATEGORY_LABELS[cat] }}</span>
                <span
                  v-if="budgetStore.summary"
                  style="font-family: var(--font-mono); color: var(--color-ink)"
                >
                  {{
                    formatMoney(
                      budgetStore.summary.allocated[cat] ?? 0,
                      budgetStore.summary.homeCurrency,
                    )
                  }}
                </span>
              </li>
            </ul>
          </div>

          <!-- Right: stats panel -->
          <div class="flex-1 space-y-6">
            <!-- Key figures -->
            <div class="grid gap-4 sm:grid-cols-3">
              <div>
                <p
                  class="text-xs font-semibold uppercase tracking-wide"
                  style="
                    color: var(--color-pencil);
                    font-family: var(--font-body);
                  "
                >
                  Total Budget
                </p>
                <p
                  class="mt-1 text-xl"
                  style="font-family: var(--font-mono); color: var(--color-ink)"
                >
                  <template v-if="budgetStore.summary">
                    {{
                      formatMoney(
                        budgetStore.summary.total,
                        budgetStore.summary.homeCurrency,
                      )
                    }}
                  </template>
                </p>
              </div>
              <div>
                <p
                  class="text-xs font-semibold uppercase tracking-wide"
                  style="
                    color: var(--color-pencil);
                    font-family: var(--font-body);
                  "
                >
                  Remaining
                </p>
                <p
                  class="mt-1 text-xl"
                  :style="{
                    fontFamily: 'var(--font-mono)',
                    color:
                      budgetStore.summary && budgetStore.summary.remaining < 0
                        ? 'var(--color-accent-danger)'
                        : 'var(--color-ink)',
                  }"
                >
                  <template v-if="budgetStore.summary">
                    {{
                      formatMoney(
                        budgetStore.summary.remaining,
                        budgetStore.summary.homeCurrency,
                      )
                    }}
                    <StaleRateBadge
                      v-if="budgetStore.summary.hasStaleRates"
                      class="ml-1"
                    />
                  </template>
                </p>
              </div>
              <div>
                <p
                  class="text-xs font-semibold uppercase tracking-wide"
                  style="
                    color: var(--color-pencil);
                    font-family: var(--font-body);
                  "
                >
                  Daily Burn Rate
                </p>
                <p
                  class="mt-1 text-xl"
                  style="font-family: var(--font-mono); color: var(--color-ink)"
                >
                  <template v-if="budgetStore.summary">
                    {{
                      formatMoney(
                        budgetStore.summary.dailyBurnRate,
                        budgetStore.summary.homeCurrency,
                      )
                    }}
                    <StaleRateBadge
                      v-if="budgetStore.summary.hasStaleRates"
                      class="ml-1"
                    />
                  </template>
                </p>
              </div>
            </div>

            <!-- Category breakdown table -->
            <div v-if="budgetStore.summary" class="overflow-x-auto">
              <table class="w-full text-sm">
                <thead>
                  <tr
                    class="text-left text-xs font-semibold uppercase tracking-wide"
                    style="
                      border-bottom: 1px solid var(--color-border);
                      color: var(--color-pencil);
                      font-family: var(--font-body);
                    "
                  >
                    <th class="pb-2 pr-4">Category</th>
                    <th class="pb-2 pr-4 text-right">Allocated</th>
                    <th class="pb-2 pr-4 text-right">Actual</th>
                    <th class="pb-2 text-right">Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="cat in BUDGET_CATEGORIES"
                    :key="cat"
                    class="text-sm"
                    :style="{
                      borderBottom: '1px solid var(--color-rule)',
                      color:
                        (budgetStore.summary.actual[cat] ?? 0) >
                        (budgetStore.summary.allocated[cat] ?? 0)
                          ? 'var(--color-accent-danger)'
                          : 'var(--color-ink-dim)',
                    }"
                  >
                    <td class="py-2 pr-4 font-medium">
                      <span class="flex items-center gap-2">
                        <span
                          class="h-2 w-2 rounded-full"
                          :style="{ backgroundColor: CATEGORY_COLOR_VARS[cat] }"
                        />
                        {{ CATEGORY_LABELS[cat] }}
                      </span>
                    </td>
                    <td
                      class="py-2 pr-4 text-right tabular-nums"
                      style="font-family: var(--font-mono)"
                    >
                      {{
                        formatMoney(
                          budgetStore.summary.allocated[cat] ?? 0,
                          budgetStore.summary.homeCurrency,
                        )
                      }}
                    </td>
                    <td
                      class="py-2 pr-4 text-right tabular-nums"
                      style="font-family: var(--font-mono)"
                    >
                      {{
                        formatMoney(
                          budgetStore.summary.actual[cat] ?? 0,
                          budgetStore.summary.homeCurrency,
                        )
                      }}
                    </td>
                    <td
                      class="py-2 text-right tabular-nums font-medium"
                      :style="{
                        fontFamily: 'var(--font-mono)',
                        color:
                          (budgetStore.summary.allocated[cat] ?? 0) -
                            (budgetStore.summary.actual[cat] ?? 0) <
                          0
                            ? 'var(--color-accent-danger)'
                            : 'var(--color-accent-success)',
                      }"
                    >
                      {{
                        formatMoney(
                          (budgetStore.summary.allocated[cat] ?? 0) -
                            (budgetStore.summary.actual[cat] ?? 0),
                          budgetStore.summary.homeCurrency,
                        )
                      }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
