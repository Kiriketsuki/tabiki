<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import BudgetDashboard from '../components/BudgetDashboard.vue'
import BudgetSetupForm from '../components/BudgetSetupForm.vue'

const route = useRoute()
const prefs = usePreferencesStore()

const slug = computed(() =>
  Array.isArray(route.params.slug) ? route.params.slug[0] : route.params.slug,
)

const showSetupForm = ref(false)

function onSetupClicked() {
  showSetupForm.value = true
}

function onCancel() {
  showSetupForm.value = false
}

function onSaved() {
  showSetupForm.value = false
}
</script>

<template>
  <div class="min-h-full px-4 py-6">
    <header class="mb-6">
      <p
        class="text-xs font-semibold uppercase tracking-[0.24em]"
        style="color: var(--color-pencil); font-family: var(--font-body)"
      >
        <FieldIcon name="budget" /> Budget
      </p>
      <h1
        class="text-2xl"
        style="font-family: var(--font-display); color: var(--color-ink)"
      >
        Trip Budget
      </h1>
    </header>

    <BudgetSetupForm
      v-if="showSetupForm"
      :trip-id="slug"
      :home-currency="prefs.defaultHomeCurrency"
      @saved="onSaved"
      @cancel="onCancel"
    />
    <BudgetDashboard v-else :trip-id="slug" @setup-clicked="onSetupClicked" />
  </div>
</template>
