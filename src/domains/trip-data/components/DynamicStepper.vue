<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
interface Props {
  steps: string[]
  activeStep: number // 0-indexed
}

const props = defineProps<Props>()

type StepState = 'completed' | 'active' | 'future'

function stepState(index: number): StepState {
  if (index < props.activeStep) return 'completed'
  if (index === props.activeStep) return 'active'
  return 'future'
}
</script>

<template>
  <div class="stepper" :style="{ '--steps': steps.length }">
    <div
      v-for="(stepLabel, index) in steps"
      :key="index"
      class="stepper__step"
      :data-state="stepState(index)"
      :aria-current="stepState(index) === 'active' ? 'step' : undefined"
    >
      <FieldIcon v-if="stepState(index) === 'completed'" name="check" />
      <span v-else>{{ index + 1 }}</span>
      <span>{{ stepLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.stepper {
  display: grid;
  grid-template-columns: repeat(var(--steps), minmax(0, 1fr));
  gap: var(--paper-gap);
}

.stepper__step {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--paper-gap);
  padding-block-end: var(--paper-unit);
  border-block-end: var(--paper-frame);
  border-color: var(--paper-rule);
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.stepper__step[data-state='active'] {
  border-color: var(--paper-ink);
  color: var(--paper-ink);
  font-weight: 700;
}

.stepper__step svg {
  inline-size: var(--paper-margin);
  block-size: var(--paper-margin);
}
</style>
