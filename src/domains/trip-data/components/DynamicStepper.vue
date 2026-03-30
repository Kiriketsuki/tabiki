<script setup lang="ts">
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

function isCompletedConnector(index: number): boolean {
  return index < props.activeStep
}
</script>

<template>
  <div class="flex items-start justify-center w-full py-4">
    <template v-for="(stepLabel, index) in steps" :key="index">
      <!-- Step: circle + label -->
      <div
        class="flex flex-col items-center"
        style="
          min-width: 64px;
          transition:
            opacity 0.3s ease,
            transform 0.3s ease;
        "
      >
        <!-- Circle -->
        <div
          class="flex items-center justify-center transition-all duration-300"
          :style="{
            width: '32px',
            height: '32px',
            borderRadius: 'var(--radius-full)',
            backgroundColor:
              stepState(index) === 'active'
                ? 'var(--color-accent-primary)'
                : stepState(index) === 'completed'
                  ? 'var(--color-accent-success)'
                  : 'transparent',
            border:
              stepState(index) === 'future'
                ? '2px solid var(--color-border)'
                : 'none',
            color:
              stepState(index) === 'future' ? 'var(--color-ink-dim)' : 'white',
            flexShrink: '0',
          }"
          :aria-current="stepState(index) === 'active' ? 'step' : undefined"
        >
          <!-- Checkmark for completed -->
          <svg
            v-if="stepState(index) === 'completed'"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            style="width: 14px; height: 14px"
          >
            <path
              d="M3 8l3.5 3.5L13 5"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <!-- Step number -->
          <span
            v-else
            :style="{
              fontFamily: 'var(--font-body)',
              fontSize: 'var(--text-sm)',
              fontWeight: '600',
              lineHeight: '1',
            }"
          >
            {{ index + 1 }}
          </span>
        </div>

        <!-- Step label -->
        <span
          class="mt-1 text-center whitespace-nowrap transition-colors duration-300"
          :style="{
            fontFamily: 'var(--font-body)',
            fontSize: 'var(--text-sm)',
            color:
              stepState(index) === 'future'
                ? 'var(--color-ink-dim)'
                : 'var(--color-ink)',
          }"
        >
          {{ stepLabel }}
        </span>
      </div>

      <!-- Connector line between steps -->
      <div
        v-if="index < steps.length - 1"
        class="flex-1 transition-all duration-300"
        style="
          max-width: 80px;
          min-width: 32px;
          height: 2px;
          margin-top: 15px;
          flex-shrink: 1;
        "
        :style="{
          background: isCompletedConnector(index)
            ? 'var(--color-accent-success)'
            : 'repeating-linear-gradient(90deg, var(--color-border) 0, var(--color-border) 6px, transparent 6px, transparent 10px)',
          opacity: isCompletedConnector(index) ? '1' : '0.7',
        }"
        aria-hidden="true"
      />
    </template>
  </div>
</template>
