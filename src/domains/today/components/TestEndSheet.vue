<script setup lang="ts">
import SheetProblem from './SheetProblem.vue'
import TodaySheet from './TodaySheet.vue'

defineProps<{ name: string; busy: boolean; error?: string }>()
const emit = defineEmits<{ putBack: []; keep: []; close: [] }>()
</script>

<template>
  <TodaySheet title="The test is over" @close="emit('close')">
    <p class="today-test__note">
      The plan of <bdi>{{ name }}</bdi> changed since the start of the test. If
      you put the plan back, all changes since then go away.
    </p>
    <div class="paper-actions paper-actions--sticky">
      <SheetProblem :texts="[error]" />
      <button
        type="button"
        class="today-button"
        :disabled="busy"
        @click="emit('keep')"
      >
        Keep the changes
      </button>
      <button
        type="button"
        class="today-button today-button--main"
        :disabled="busy"
        @click="emit('putBack')"
      >
        Put the plan back
      </button>
    </div>
  </TodaySheet>
</template>
