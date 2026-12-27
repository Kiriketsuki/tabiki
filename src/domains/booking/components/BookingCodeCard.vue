<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { PaperButton } from '@/shared/ui/paper'

defineProps<{ busy: boolean }>()
const emit = defineEmits<{ save: [code: string] }>()

const code = ref('')
const typed = computed(() => code.value.trim())
const field = useTemplateRef<HTMLInputElement>('field')
onMounted(() => field.value?.focus())
</script>

<template>
  <form
    class="booking-code-card"
    @submit.prevent="typed && emit('save', typed)"
  >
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
