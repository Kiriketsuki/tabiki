<template>
  <div class="form-builder-tab">
    <!-- Main layout: wizard left, preview right -->
    <div class="builder-layout">
      <!-- Wizard panel -->
      <div class="wizard-panel">
        <!-- Compact pill stepper -->
        <div
          class="pill-stepper"
          role="tablist"
          aria-label="Import wizard steps"
        >
          <template v-for="(step, index) in WIZARD_STEPS" :key="step">
            <button
              type="button"
              role="tab"
              class="pill"
              :class="{
                'pill--active': wizardStep === step,
                'pill--completed': isCompleted(step),
                'pill--future': isFuture(step),
              }"
              :aria-selected="wizardStep === step"
              :aria-current="wizardStep === step ? 'step' : undefined"
              @click="setWizardStep(step)"
            >
              <span
                v-if="isCompleted(step)"
                class="pill-check"
                aria-hidden="true"
                ><FieldIcon name="check"
              /></span>
              {{ STEP_LABELS[step] }}
            </button>
            <div
              v-if="index < WIZARD_STEPS.length - 1"
              class="pill-connector"
              aria-hidden="true"
            />
          </template>
        </div>

        <!-- Step content -->
        <div class="wizard-content">
          <FormWizardTrip
            v-if="wizardStep === 'trip'"
            :trip-data="tripData"
            @update="updateTrip"
            @add-destination="addDestination"
            @remove-destination="removeDestination"
          />

          <FormWizardDays
            v-else-if="wizardStep === 'days'"
            :days="daysData"
            :start-date="tripData.start_date"
            @add-day="addDay"
            @remove-day="removeDay"
            @update-day="handleUpdateDay"
          />

          <FormWizardItems
            v-else-if="wizardStep === 'items'"
            :days="daysData"
            @add-item="addItem"
            @remove-item="removeItem"
            @update-item="updateItem"
          />

          <FormWizardReview
            v-else-if="wizardStep === 'review'"
            :trip-data="tripData"
            :days="daysData"
            @import="handleImport"
          />
        </div>

        <!-- Navigation -->
        <div class="wizard-nav">
          <button
            v-if="wizardStep !== 'trip'"
            type="button"
            class="nav-btn nav-btn--back"
            @click="goBack"
          >
            <FieldIcon name="back" /> Back
          </button>
          <div class="nav-spacer" />
          <button
            v-if="wizardStep !== 'review'"
            type="button"
            class="nav-btn nav-btn--next"
            :disabled="!canAdvance"
            @click="goNext"
          >
            <FieldIcon name="next" /> Next
          </button>
        </div>
      </div>

      <!-- Live preview panel (desktop) -->
      <div
        class="preview-panel"
        :class="{ 'preview-panel--mobile-open': mobilePreviewOpen }"
      >
        <div class="preview-header">
          <span class="preview-title">Live .trkip Preview</span>
          <button
            type="button"
            class="preview-collapse-btn"
            aria-label="Hide preview"
            @click="mobilePreviewOpen = false"
          >
            <FieldIcon name="close" />
          </button>
        </div>
        <div
          class="preview-content"
          :class="{ 'preview-content--blurred': !previewHovered }"
          @mouseenter="previewHovered = true"
          @mouseleave="previewHovered = false"
          @touchstart="previewHovered = true"
          @touchend="previewHovered = false"
        >
          <template v-if="previewFiles.size > 0">
            <div
              v-for="[filename, content] in previewFiles"
              :key="filename"
              class="preview-file"
            >
              <div class="preview-filename">{{ filename }}</div>
              <pre class="preview-pre">{{ content }}</pre>
            </div>
          </template>
          <div v-else class="preview-empty">
            Fill in trip details to see the .trkip preview.
          </div>
        </div>
      </div>
    </div>

    <!-- Mobile preview toggle -->
    <button
      type="button"
      class="mobile-preview-toggle"
      @click="mobilePreviewOpen = !mobilePreviewOpen"
    >
      <span>{{ mobilePreviewOpen ? 'Hide' : 'Show' }} .trkip Preview</span>
      <span
        class="toggle-icon"
        :class="{ 'toggle-icon--open': mobilePreviewOpen }"
        ><FieldIcon name="up"
      /></span>
    </button>
  </div>
</template>

<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, watch, onUnmounted } from 'vue'
import { useFormBuilder } from '../composables/use-form-builder'
import FormWizardTrip from './FormWizardTrip.vue'
import FormWizardDays from './FormWizardDays.vue'
import FormWizardItems from './FormWizardItems.vue'
import FormWizardReview from './FormWizardReview.vue'
import type { WizardStep } from '../composables/use-form-builder'

const emit = defineEmits<{
  data: [result: Map<string, string>]
}>()

const {
  wizardStep,
  tripData,
  daysData,
  setWizardStep,
  updateTrip,
  addDestination,
  removeDestination,
  addDay,
  removeDay,
  addItem,
  removeItem,
  updateItem,
  canAdvance,
  serialize,
  WIZARD_STEPS,
} = useFormBuilder()

const STEP_LABELS: Record<WizardStep, string> = {
  trip: 'Trip',
  days: 'Days',
  items: 'Items',
  review: 'Review',
}

const stepOrder = WIZARD_STEPS

function stepIndex(step: WizardStep): number {
  return stepOrder.indexOf(step)
}

function isCompleted(step: WizardStep): boolean {
  return stepIndex(step) < stepIndex(wizardStep.value)
}

function isFuture(step: WizardStep): boolean {
  return stepIndex(step) > stepIndex(wizardStep.value)
}

function goNext(): void {
  const index = stepIndex(wizardStep.value)
  if (index < stepOrder.length - 1) {
    setWizardStep(stepOrder[index + 1])
  }
}

function goBack(): void {
  const index = stepIndex(wizardStep.value)
  if (index > 0) {
    setWizardStep(stepOrder[index - 1])
  }
}

function handleUpdateDay(
  index: number,
  partial: { title?: string; cities?: string[] },
): void {
  const day = daysData.value[index]
  if (!day) return
  const updated = { ...day, ...partial }
  const newDays = daysData.value.map((d, i) => (i === index ? updated : d))
  daysData.value = newDays
}

function handleImport(): void {
  try {
    const result = serialize()
    emit('data', result)
  } catch {
    // serialization failed — form data is incomplete
  }
}

// Live preview
const previewFiles = ref<Map<string, string>>(new Map())
const previewHovered = ref(false)
const mobilePreviewOpen = ref(false)

let debounceTimer: ReturnType<typeof setTimeout> | null = null

function updatePreview(): void {
  try {
    previewFiles.value = serialize()
  } catch {
    previewFiles.value = new Map()
  }
}

watch(
  [tripData, daysData],
  () => {
    if (debounceTimer !== null) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(updatePreview, 500)
  },
  { deep: true },
)

onUnmounted(() => {
  if (debounceTimer !== null) clearTimeout(debounceTimer)
})
</script>

<style scoped>
.form-builder-tab {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.builder-layout {
  display: flex;
  gap: var(--space-6);
  flex: 1;
  min-height: 0;
}

/* Wizard panel */
.wizard-panel {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

/* Pill stepper */
.pill-stepper {
  display: flex;
  align-items: center;
  gap: 0;
  flex-wrap: nowrap;
}

.pill {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-stamp);
  border: 1px solid transparent;
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
  transition:
    background var(--motion-feedback),
    color var(--motion-feedback);
  white-space: nowrap;
  background: var(--color-border);
  color: var(--color-ink-dim);
}

.pill--active {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
}

.pill--completed {
  background: var(--color-accent-success);
  color: var(--color-on-accent);
}

.pill--future {
  border: 1px solid var(--color-edge);
  background: var(--color-border);
  color: var(--color-ink-dim);
  cursor: pointer;
}

.pill-check {
  font-size: 10px;
  line-height: 1;
}

.pill-connector {
  width: 6px;
  height: 1px;
  background: var(--color-border);
  flex-shrink: 0;
}

/* Wizard content */
.wizard-content {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}

/* Navigation */
.wizard-nav {
  display: flex;
  align-items: center;
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-border);
}

.nav-spacer {
  flex: 1;
}

.nav-btn {
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-stamp);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition:
    opacity var(--motion-feedback),
    background var(--motion-feedback);
  border: none;
}

.nav-btn--back {
  background: transparent;
  color: var(--color-ink-dim);
  border: 1px solid var(--color-edge);
}

.nav-btn--back:hover {
  background: var(--color-border);
  color: var(--color-ink);
}

.nav-btn--next {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
}

.nav-btn--next:hover:not(:disabled) {
  opacity: 0.9;
}

.nav-btn--next:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* Preview panel */
.preview-panel {
  width: 320px;
  flex-shrink: 0;
  display: none;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  overflow: hidden;
  background: var(--color-surface);
}

@media (min-width: 1024px) {
  .preview-panel {
    display: flex;
  }
}

.preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-2) var(--space-3);
  background: var(--color-bg);
  border-bottom: 1px solid var(--color-border);
}

.preview-title {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-ink-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.preview-collapse-btn {
  display: none;
  background: transparent;
  border: none;
  color: var(--color-ink-dim);
  font-size: var(--text-sm);
  cursor: pointer;
  min-width: var(--tap-target);
}

.preview-content {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-3);
  transition:
    filter var(--motion-reveal),
    opacity var(--motion-reveal);
}

.preview-content--blurred {
  opacity: 0.5;
}

.preview-content--blurred:hover {
  opacity: 1;
}

.preview-file {
  margin-bottom: var(--space-4);
}

.preview-filename {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-accent-primary);
  margin-bottom: var(--space-1);
  padding: 2px var(--space-2);
  background: color-mix(in oklch, var(--color-accent-primary) 10%, transparent);
  border-radius: var(--radius-paper);
  display: inline-block;
}

.preview-pre {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink);
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-paper);
  padding: var(--space-3);
  margin: 0;
  overflow-x: auto;
}

.preview-empty {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  font-style: italic;
  text-align: center;
  padding: var(--space-6) var(--space-4);
}

/* On a phone the preview sits in the page. A fixed panel covers the tab bar. */
@media (max-width: 1023px) {
  .builder-layout {
    flex-direction: column;
  }

  .preview-panel--mobile-open {
    display: flex;
    width: 100%;
  }
}

.preview-panel--mobile-open .preview-collapse-btn {
  display: block;
}

/* Mobile toggle button */
.mobile-preview-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2);
  background: var(--color-surface);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-stamp);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  cursor: pointer;
  transition: background var(--motion-feedback);
  margin-top: var(--space-3);
}

.mobile-preview-toggle:hover {
  background: var(--color-bg);
}

@media (min-width: 1024px) {
  .mobile-preview-toggle {
    display: none;
  }
}

.toggle-icon {
  font-size: 10px;
  transition: transform var(--motion-panel);
}

.toggle-icon--open {
  transform: rotate(180deg);
}
</style>
