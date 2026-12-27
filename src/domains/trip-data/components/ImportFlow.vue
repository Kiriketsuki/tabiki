<script setup lang="ts">
import { FULL_MESSAGE } from '@/shared/db/storage-full'
import { askToKeepTrips } from '@/shared/db/persistent-storage'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, inject, ref } from 'vue'
import { useRouter } from 'vue-router'
import type {
  DayChoice,
  ImportFileError,
  InputWay,
} from '@/domains/trip-data/types/import-types'
import DynamicStepper from './DynamicStepper.vue'
import InputStep from './InputStep.vue'
import ImportErrors from './ImportErrors.vue'
import PreviewTimeline from './PreviewTimeline.vue'
import MergeView from './MergeView.vue'
import MissingFiles from './MissingFiles.vue'
import { useImportFlow } from '../composables/use-import-flow'
import { BUDGET_KEPT } from '@/domains/trip-data/validators/budget-currency'
import {
  IMPORT_FAILED,
  useImportStore,
} from '@/domains/trip-data/stores/import-store'
import {
  DB_KEY,
  FIND_EXISTING_TRIP_KEY,
  EXISTS_BY_SLUG_KEY,
} from '../injection-keys'

const router = useRouter()
const flow = useImportFlow()
const inputWay = ref<InputWay>('upload')
const importStore = useImportStore()

const db = inject(DB_KEY)
const findExistingTrip = inject(FIND_EXISTING_TRIP_KEY)
const existsBySlug = inject(EXISTS_BY_SLUG_KEY)

const stepLabels = computed<string[]>(() =>
  flow.stepCount.value === 3
    ? ['Choose', 'Check', 'Compare']
    : ['Choose', 'Check'],
)

const showBack = computed<boolean>(() => flow.step.value > 1)

const importErrors = computed<ImportFileError[]>(() => {
  if (flow.step.value === 1 || importStore.phase !== 'error') return []
  const result = importStore.importResult
  const reasons =
    result?.status === 'error'
      ? result.errors.map((e) => e.message)
      : [importStore.error ?? IMPORT_FAILED]
  return reasons.map((error) => ({ error }))
})

// The merge page does not show the budget, so it must say when the budget stays.
const mergeNotices = computed<string[]>(() => {
  const result = importStore.importResult
  if (flow.step.value !== 3 || result?.status !== 'conflict') return []
  return result.warnings
    .filter((warning) => warning.code === BUDGET_KEPT)
    .map((warning) => warning.message)
})

// Drops the last attempt, so that the next one can start. A running import stays.
function resetImport(): void {
  if (importStore.phase === 'validating' || importStore.phase === 'applying') {
    return
  }
  importStore.reset()
}

function onInputSubmit(data: Map<string, string>): void {
  resetImport()
  flow.setInputData(data)
  // processInput() is called inside setInputData; on success, step advances to 2
}

function goBack(): void {
  if (flow.step.value > 1) {
    resetImport()
    flow.step.value = (flow.step.value - 1) as 1 | 2 | 3
  }
}

// The trip is saved. If files are missing, the person reads the message first.
const missingFiles = ref<readonly string[]>([])

async function finishImport(): Promise<void> {
  const result = importStore.importResult
  if (importStore.phase !== 'done' || result?.status !== 'success') return
  void askToKeepTrips()
  if (missingFiles.value.length === 0 && result.missingFiles?.length) {
    missingFiles.value = result.missingFiles
    return
  }
  importStore.reset()
  await router.push({ name: 'trip-detail', params: { slug: result.trip.slug } })
}

async function onNext(): Promise<void> {
  if (flow.step.value === 2) {
    if (!flow.inputData.value || !db || !findExistingTrip || !existsBySlug)
      return

    resetImport()
    await importStore.startImport(
      flow.inputData.value,
      db,
      findExistingTrip,
      existsBySlug,
    )

    await finishImport()

    if (
      importStore.phase === 'conflict' &&
      importStore.importResult?.status === 'conflict'
    ) {
      const { incoming, existing } = importStore.importResult
      importStore.prepareMerge(incoming, existing)
      flow.step.value = 3
      flow.stepCount.value = 3
    }
  }
}

async function onApplyMerge(choices: Map<string, DayChoice>): Promise<void> {
  if (!db) return
  await importStore.executeMerge(choices, db)
  await finishImport()
}
</script>

<template>
  <div
    v-if="missingFiles.length > 0"
    class="import-flow mx-auto w-full py-2 sm:p-8"
    style="max-width: 720px"
  >
    <MissingFiles :names="missingFiles" @close="finishImport" />
  </div>
  <div
    v-else
    class="import-flow mx-auto w-full py-2 sm:p-8"
    style="max-width: 720px"
  >
    <!-- Stepper -->
    <DynamicStepper :steps="stepLabels" :active-step="flow.step.value - 1" />

    <p
      v-for="notice in mergeNotices"
      :key="notice"
      role="status"
      class="mt-[var(--space-4)] rounded-[var(--radius-paper)] border border-[var(--color-border)] bg-[var(--color-surface)] px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-sm)] text-[var(--color-ink)]"
    >
      {{ notice }}
    </p>

    <div class="mt-3 relative overflow-hidden">
      <!-- Each step gets a new element at once, and only CSS moves it in. So a step
           never waits for the motion of the step before it. -->
      <div :key="flow.step.value" class="import-step">
        <!-- Step 1: Input -->
        <InputStep
          v-if="flow.step.value === 1"
          v-model:way="inputWay"
          @submit="onInputSubmit"
          @change="flow.clearErrors"
        />

        <!-- Step 2: Preview -->
        <PreviewTimeline
          v-else-if="flow.step.value === 2"
          :folder="flow.parsedFolder.value"
          :validation="flow.validationResult.value"
        />

        <!-- Step 3: Merge (conflict only) -->
        <MergeView
          v-else-if="flow.step.value === 3 && importStore.mergePlan !== null"
          :merge-plan="importStore.mergePlan"
          @apply="onApplyMerge"
        />
      </div>
    </div>

    <ImportErrors
      v-if="flow.step.value === 1 && flow.parseErrors.value.length > 0"
      :errors="flow.parseErrors.value"
    />

    <p
      v-if="importStore.phase === 'error' && importStore.error === FULL_MESSAGE"
      role="alert"
      class="mt-4 text-ink"
    >
      {{ FULL_MESSAGE }}
    </p>
    <ImportErrors
      v-else-if="importErrors.length > 0"
      :errors="importErrors"
      title="Tabiki cannot import your trip."
      advice="Try once more. If your files are wrong, correct them, press Back and add your trip again."
    />

    <!-- A long trip must not push "Import" out of view. -->
    <div
      class="flex items-center justify-between mt-4"
      :class="
        flow.step.value === 2 &&
        'sticky bottom-0 -mx-4 border-t border-border bg-bg px-4 py-3'
      "
    >
      <!-- Back -->
      <button
        v-if="showBack"
        type="button"
        class="transition-colors duration-(--motion-panel)"
        style="
          padding: var(--space-2) var(--space-4);
          border-radius: var(--radius-stamp);
          border: 1px solid var(--color-edge);
          font-family: var(--font-body);
          font-size: var(--text-sm);
          color: var(--color-ink-dim);
          background: transparent;
          cursor: pointer;
        "
        @click="goBack"
      >
        <FieldIcon name="back" /> Back
      </button>
      <div v-else />

      <!-- Step 2: Import. InputStep has its own Next, and MergeView its own Apply. -->
      <button
        v-if="flow.step.value === 2"
        type="button"
        :disabled="!flow.canAdvance.value"
        class="transition-colors duration-(--motion-panel)"
        style="
          padding: var(--space-2) var(--space-6);
          border-radius: var(--radius-stamp);
          border: none;
          font-family: var(--font-body);
          font-size: var(--text-sm);
          font-weight: 600;
          background: var(--color-accent-success);
          color: var(--color-on-accent);
        "
        :style="{
          opacity: flow.canAdvance.value ? '1' : '0.4',
          cursor: flow.canAdvance.value ? 'pointer' : 'not-allowed',
        }"
        @click="onNext"
      >
        <FieldIcon name="upload" /> Import
      </button>

      <div v-else />
    </div>
  </div>
</template>

<style scoped>
.import-step {
  animation: import-step var(--motion-panel) var(--ease-standard);
}

/* A day that gets the focus must stop above the bar with "Import". */
.import-step :deep(:is(button, [role='button'])) {
  scroll-margin-bottom: 6rem;
}

@keyframes import-step {
  from {
    transform: translateX(16px);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .import-step {
    animation: none;
  }
}
</style>
