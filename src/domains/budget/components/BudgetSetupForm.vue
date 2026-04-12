<script setup lang="ts">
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

// Keep allocation currencies in sync with home currency changes
watch(homeCurrency, (newCurrency) => {
  for (const cat of BUDGET_CATEGORIES) {
    allocationCurrencies.value[cat] = newCurrency
  }
})

async function onSubmit() {
  try {
    const plan = await budgetStore.createPlan({
      tripId: props.tripId,
      homeCurrency: homeCurrency.value,
      totalAmount: totalAmount.value,
      allocations: { ...allocations.value },
    })
    emit('saved', plan)
  } catch {
    // error surfaced via budgetStore.error
  }
}
</script>

<template>
  <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
    <h2 class="mb-6 text-xl font-semibold text-slate-900">Set up budget</h2>

    <form class="space-y-6" @submit.prevent="onSubmit">
      <!-- Error banner -->
      <div
        v-if="budgetStore.error"
        class="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
      >
        {{ budgetStore.error }}
      </div>

      <!-- Total budget + home currency -->
      <div class="flex flex-wrap items-end gap-4">
        <div class="flex-1">
          <label class="mb-1 block text-sm font-medium text-slate-700">
            Total budget
          </label>
          <input
            v-model.number="totalAmount"
            type="number"
            min="0"
            step="0.01"
            class="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder="0.00"
            :disabled="budgetStore.loading"
            required
          />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-slate-700">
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
        <p class="text-sm font-medium text-slate-700">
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
          class="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-300 hover:text-slate-900 disabled:opacity-50"
          :disabled="budgetStore.loading"
          @click="emit('cancel')"
        >
          Cancel
        </button>
        <button
          type="submit"
          class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          :disabled="budgetStore.loading"
        >
          <span v-if="budgetStore.loading">Saving…</span>
          <span v-else>Save budget</span>
        </button>
      </div>
    </form>
  </div>
</template>
