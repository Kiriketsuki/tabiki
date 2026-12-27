<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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
    <p v-if="error" class="today-problem" role="alert">
      <FieldIcon name="warning" />
      <span>{{ error }}</span>
    </p>
    <div class="today-actions">
      <button
        type="button"
        class="today-button today-button--main"
        :disabled="busy"
        @click="emit('putBack')"
      >
        Put the plan back
      </button>
      <button
        type="button"
        class="today-button today-button--wide"
        :disabled="busy"
        @click="emit('keep')"
      >
        Keep the changes
      </button>
    </div>
  </TodaySheet>
</template>
