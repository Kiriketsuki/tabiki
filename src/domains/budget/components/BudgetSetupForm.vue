<script setup lang="ts">
import { PaperButton, PaperMessage, PaperSheet } from '@/shared/ui/paper'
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
  <PaperSheet class="budget-form">
    <h2>Set up budget</h2>

    <form @submit.prevent="onSubmit">
      <PaperMessage v-if="budgetStore.error" kind="alert">
        {{ budgetStore.error }}
      </PaperMessage>

      <div class="paper-field">
        <label for="budget-total">Budget</label>
        <input
          id="budget-total"
          v-model.number="totalAmount"
          type="number"
          min="0"
          step="0.01"
          placeholder="0.00"
          :disabled="budgetStore.loading"
          required
        />
      </div>

      <div class="paper-field">
        <label for="budget-currency">Your currency</label>
        <CurrencyPicker
          id="budget-currency"
          v-model="homeCurrency"
          :disabled="budgetStore.loading"
        />
      </div>

      <p class="budget-form__part">How much for what?</p>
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

      <PaperButton type="submit" kind="primary" :disabled="budgetStore.loading">
        <span v-if="budgetStore.loading">Saving…</span>
        <span v-else>Save budget</span>
      </PaperButton>
      <PaperButton :disabled="budgetStore.loading" @click="emit('cancel')">
        Cancel
      </PaperButton>
    </form>
  </PaperSheet>
</template>

<style scoped>
.budget-form {
  padding-block: var(--paper-gap) var(--paper-section);
}

form {
  display: grid;
  gap: var(--paper-gap);
}

h2 {
  font: var(--paper-title);
}

.budget-form__part {
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
  font-weight: 700;
}
</style>
