<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { PaperButton } from '@/shared/ui/paper'
import LeaveQuestion from '@/shared/ui/LeaveQuestion.vue'
import { useLeaveQuestion } from '@/shared/use-leave-question'

const props = defineProps<{ busy: boolean }>()
const emit = defineEmits<{ save: [code: string] }>()

const code = ref('')
const typed = computed(() => code.value.trim())
const field = useTemplateRef<HTMLInputElement>('field')
onMounted(() => field.value?.focus())

const { asksToLeave, stay, leave } = useLeaveQuestion({
  isChanged: () => typed.value !== '',
  isSaving: () => props.busy,
  // This field has no way to close it.
  close: () => {},
})
</script>

<template>
  <form
    class="booking-code-card"
    @submit.prevent="typed && emit('save', typed)"
  >
    <LeaveQuestion v-if="asksToLeave" @stay="stay" @leave="leave" />
    <div class="paper-field">
      <label for="booking-code-new">Booking code</label>
      <input
        id="booking-code-new"
        ref="field"
        v-model="code"
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
      />
    </div>
    <PaperButton type="submit" kind="primary" :disabled="busy || !typed">
      Save code
    </PaperButton>
  </form>
</template>

<style scoped>
.booking-code-card {
  display: grid;
  gap: var(--paper-gap);
}
</style>
