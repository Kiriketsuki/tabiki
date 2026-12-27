<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, watch } from 'vue'
import { useBudgetStore } from '@/domains/budget/stores/budget-store'
import { BUDGET_CATEGORIES } from '@/domains/budget/models/budget-types'
import type { BudgetCategory } from '@/domains/budget/models/budget-types'
import type { PersistedBudgetPlan } from '@/domains/budget/models/persisted'
import CurrencyPicker from './CurrencyPicker.vue'
import CategoryAllocationInput from './CategoryAllocationInput.vue'

const props = defineProps<{
  tripId: string
  homeCurrency?: string
}>()

const emit = defineEmits<{
  saved: [plan: PersistedBudgetPlan]
  cancel: []
}>()

const budgetStore = useBudgetStore()

const totalAmount = ref<number>(0)
const homeCurrency = ref<string>(props.homeCurrency ?? 'USD')

const allocations = ref<Record<BudgetCategory, number>>({
  flights: 0,
  hotels: 0,
  food: 0,
  activities: 0,
  misc: 0,
})

const allocationCurrencies = ref<Record<BudgetCategory, string>>({
  flights: homeCurrency.value,
  hotels: homeCurrency.value,
  food: homeCurrency.value,
  activities: homeCurrency.value,
  misc: homeCurrency.value,
})

watch(homeCurrency, (newCurrency, oldCurrency) => {
  for (const cat of BUDGET_CATEGORIES) {
    // A currency that the person chose for a category stays.
    if (allocationCurrencies.value[cat] === oldCurrency) {
      allocationCurrencies.value[cat] = newCurrency
    }
  }
})

async function onSubmit() {
  try {
    const plan = await budgetStore.createPlan({
      tripId: props.tripId,
      homeCurrency: homeCurrency.value,
      totalAmount: totalAmount.value,
      allocations: { ...allocations.value },
      allocationCurrencies: { ...allocationCurrencies.value },
    })
    emit('saved', plan)
  } catch {
    // error surfaced via budgetStore.error
  }
}
</script>

<template>
  <div
    class="p-6"
    style="
      border-radius: var(--radius-card);
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      box-shadow: var(--shadow-sm);
    "
  >
    <h2
      class="mb-4 text-xl"
      style="font-family: var(--font-display); color: var(--color-ink)"
    >
      Set up budget
    </h2>

    <form class="space-y-4" @submit.prevent="onSubmit">
      <!-- Error banner -->
      <div
        v-if="budgetStore.error"
        class="px-4 py-3 text-sm"
        style="
          border-radius: var(--radius-paper);
          border: 1px solid var(--color-accent-danger);
          background: var(--color-surface);
          color: var(--color-accent-danger);
        "
      >
        {{ budgetStore.error }}
      </div>

      <!-- Total budget + home currency -->
      <div class="flex flex-wrap items-end gap-4">
        <div class="flex-1">
          <label
            for="budget-total"
            class="mb-1 block text-sm font-medium"
            style="color: var(--color-ink); font-family: var(--font-body)"
          >
            Total budget
          </label>
          <input
            id="budget-total"
            v-model.number="totalAmount"
            type="number"
            min="0"
            step="0.01"
            class="w-full px-3 py-2 text-sm focus:outline-none"
            style="
              border-radius: var(--radius-paper);
              border: 1px solid var(--color-border);
              background: var(--color-surface);
              color: var(--color-ink);
              font-family: var(--font-mono);
            "
            placeholder="0.00"
            :disabled="budgetStore.loading"
            required
          />
        </div>
        <div>
          <label
            class="mb-1 block text-sm font-medium"
            style="color: var(--color-ink); font-family: var(--font-body)"
          >
            Home currency
          </label>
          <CurrencyPicker
            v-model="homeCurrency"
            :disabled="budgetStore.loading"
          />
        </div>
      </div>

      <!-- Category allocations -->
      <div class="space-y-3">
        <p
          class="text-sm font-medium"
          style="color: var(--color-ink); font-family: var(--font-body)"
        >
          Allocations per category
        </p>
        <CategoryAllocationInput
          v-for="cat in BUDGET_CATEGORIES"
          :key="cat"
          :category="cat"
          :model-value="allocations[cat]"
          :currency="allocationCurrencies[cat]"
          :disabled="budgetStore.loading"
          @update:model-value="allocations[cat] = $event"
          @update:currency="allocationCurrencies[cat] = $event"
        />
      </div>

      <!-- Actions -->
      <div class="flex justify-end gap-3">
        <button
          type="button"
          class="px-4 py-2 text-sm font-medium disabled:opacity-50"
          style="
            border-radius: var(--radius-stamp);
            border: 1px solid var(--color-border);
            background: var(--color-surface);
            color: var(--color-ink);
          "
          :disabled="budgetStore.loading"
          @click="emit('cancel')"
        >
          <FieldIcon name="close" /> Cancel
        </button>
        <button
          type="submit"
          class="px-4 py-2 text-sm font-medium disabled:opacity-50"
          style="
            border-radius: var(--radius-stamp);
            background: var(--color-accent-primary);
            color: var(--color-surface);
          "
          :disabled="budgetStore.loading"
        >
          <span v-if="budgetStore.loading">Saving…</span>
          <span v-else>Save budget</span>
        </button>
      </div>
    </form>
  </div>
</template>
