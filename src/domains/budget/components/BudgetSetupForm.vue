<script setup lang="ts">
import LeaveQuestion from '@/shared/ui/LeaveQuestion.vue'
import { PaperButton, PaperMessage, PaperSheet } from '@/shared/ui/paper'
import { useLeaveQuestion } from '@/shared/use-leave-question'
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

/** The budget of this trip, when the person changes one. */
const saved =
  budgetStore.plan?.trip_id === props.tripId ? budgetStore.plan : null
const savedAmount = (category: BudgetCategory) =>
  (saved &&
    budgetStore.categories.find((item) => item.category === category)
      ?.allocated_amount) ||
  0

const totalAmount = ref<number>(saved?.total_amount ?? 0)
const homeCurrency = ref<string>(
  saved?.home_currency ?? props.homeCurrency ?? 'USD',
)

const allocations = ref<Record<BudgetCategory, number>>({
  flights: savedAmount('flights'),
  hotels: savedAmount('hotels'),
  food: savedAmount('food'),
  activities: savedAmount('activities'),
  misc: savedAmount('misc'),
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

const numbers = () =>
  JSON.stringify([
    totalAmount.value,
    homeCurrency.value,
    allocations.value,
    allocationCurrencies.value,
  ])
const opened = numbers()
const { asksToLeave, tryClose, stay, leave } = useLeaveQuestion({
  isChanged: () => numbers() !== opened,
  isSaving: () => budgetStore.loading,
  close: () => emit('cancel'),
})

async function onSubmit() {
  try {
    const input = {
      tripId: props.tripId,
      homeCurrency: homeCurrency.value,
      totalAmount: totalAmount.value,
      allocations: { ...allocations.value },
      allocationCurrencies: { ...allocationCurrencies.value },
    }
    const plan = saved
      ? await budgetStore.updatePlan(saved.id, input)
      : await budgetStore.createPlan(input)
    emit('saved', plan)
  } catch {
    // error surfaced via budgetStore.error
  }
}
</script>

<template>
  <PaperSheet class="budget-form">
    <h2>{{ saved ? 'Change budget' : 'Set up budget' }}</h2>

    <LeaveQuestion v-if="asksToLeave" @stay="stay" @leave="leave" />
    <form @submit.prevent="onSubmit">
      <PaperMessage v-if="budgetStore.error" kind="alert">
        {{ budgetStore.error }}
      </PaperMessage>

      <div class="paper-fields">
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

      <div class="paper-actions paper-actions--sticky">
        <PaperButton :disabled="budgetStore.loading" @click="tryClose">
          Cancel
        </PaperButton>
        <PaperButton
          type="submit"
          kind="primary"
          :disabled="budgetStore.loading"
        >
          <span v-if="budgetStore.loading">Saving…</span>
          <span v-else>Save budget</span>
        </PaperButton>
      </div>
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

/* The arrows of the browser have a colour of their own. */
input[type='number'] {
  appearance: textfield;
}

input[type='number']::-webkit-inner-spin-button {
  appearance: none;
}

.budget-form__part {
  border-block-start: var(--paper-fold);
  padding-block-start: var(--paper-gap);
  font-weight: 700;
}
</style>
