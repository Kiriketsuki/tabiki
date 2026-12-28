<script setup lang="ts">
import { FULL_MESSAGE } from '@/shared/db/storage-full'
import { askToKeepTrips } from '@/shared/db/persistent-storage'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'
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
import type { MoveDecisions } from '@/domains/trip-data/services/moved-stops'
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

async function onApplyMerge(
  choices: Map<string, DayChoice>,
  moves: MoveDecisions,
): Promise<void> {
  if (!db) return
  await importStore.executeMerge(choices, db, moves)
  await finishImport()
}
</script>

<template>
  <div v-if="missingFiles.length > 0" class="import-flow">
    <MissingFiles :names="missingFiles" @close="finishImport" />
  </div>
  <div v-else class="import-flow">
    <DynamicStepper :steps="stepLabels" :active-step="flow.step.value - 1" />

    <PaperMessage v-for="notice in mergeNotices" :key="notice">
      {{ notice }}
    </PaperMessage>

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

    <ImportErrors
      v-if="flow.step.value === 1 && flow.parseErrors.value.length > 0"
      :errors="flow.parseErrors.value"
    />

    <PaperMessage
      v-if="importStore.phase === 'error' && importStore.error === FULL_MESSAGE"
      kind="alert"
    >
      {{ FULL_MESSAGE }}
    </PaperMessage>
    <ImportErrors
      v-else-if="importErrors.length > 0"
      :errors="importErrors"
      title="Tabiki cannot import your trip."
      advice="Try once more. If your files are wrong, correct them, press Back and add your trip again."
    />

    <!-- A long trip must not push "Import" out of view. InputStep has its own Next,
         and MergeView its own button to save. -->
    <div
      v-if="showBack"
      class="import-flow__actions"
      :data-sticky="flow.step.value === 2 || undefined"
    >
      <PaperButton @click="goBack">Back</PaperButton>
      <PaperButton
        v-if="flow.step.value === 2"
        kind="primary"
        :disabled="!flow.canAdvance.value"
        @click="onNext"
      >
        Import
      </PaperButton>
    </div>
  </div>
</template>

<style scoped>
.import-flow {
  display: grid;
  align-content: start;
  gap: var(--paper-margin);
  min-inline-size: 0;
}

.import-flow__actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--paper-gap);
  padding-block: var(--paper-gap);
}

.import-flow__actions[data-sticky] {
  position: sticky;
  inset-block-end: 0;
  background: var(--paper-bg);
  border-block-start: var(--paper-line);
}

.import-step {
  min-inline-size: 0;
  animation: import-step var(--motion-panel) var(--ease-standard);
}

/* A day that gets the focus must stop above the bar with "Import". */
.import-step :deep(button) {
  scroll-margin-block-end: calc(2 * var(--paper-hit));
}

@keyframes import-step {
  from {
    transform: translateX(var(--paper-margin));
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .import-step {
    animation: none;
  }
}
</style>
