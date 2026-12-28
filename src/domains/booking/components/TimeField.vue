<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useFormCheck } from './form-checks'

// The time field of a browser shows "11:50 pm" on many phones, so this one is
// a text field with a clock of 24 hours.
const props = defineProps<{
  modelValue: string
  label: string
  inputId: string
}>()
const emit = defineEmits<{ 'update:modelValue': [time: string] }>()

const FAULT = 'Tabiki cannot read this time. Write it like 23:50.'
// Seconds stay out of sight. Other old text shows as a whole.
const shown = () =>
  props.modelValue.match(/^(\d{2}:\d{2}):\d{2}$/)?.[1] ?? props.modelValue
const text = ref(shown())
const fault = ref(false)
const input = useTemplateRef<HTMLInputElement>('input')

watch(
  () => props.modelValue,
  () => {
    text.value = shown()
    fault.value = false
  },
)

/** "7:05", "0705" and "7.05" are all five past seven. */
function readTime(typed: string): string | null {
  const match = typed.trim().match(/^(\d{1,2})[:.h]?([0-5]\d)$/)
  if (!match || Number(match[1]) > 23) return null
  return `${match[1].padStart(2, '0')}:${match[2]}`
}

function commit(): void {
  // The old text again takes an old message away.
  if (text.value === shown()) {
    fault.value = false
    input.value?.setCustomValidity('')
    return
  }
  const time = text.value.trim() === '' ? '' : readTime(text.value)
  fault.value = time === null
  input.value?.setCustomValidity(time === null ? FAULT : '')
  if (time === null) return
  text.value = time
  emit('update:modelValue', time)
}

useFormCheck(() => {
  commit()
  return !fault.value
})

const hintId = computed(() => `${props.inputId}-hint`)
</script>

<template>
  <div class="paper-field">
    <label :for="inputId">{{ label }}</label>
    <input
      :id="inputId"
      ref="input"
      v-model="text"
      inputmode="numeric"
      autocomplete="off"
      placeholder="HH:MM"
      :aria-invalid="fault"
      :aria-describedby="fault ? hintId : undefined"
      @input="input?.setCustomValidity('')"
      @change="commit"
    />
    <p v-if="fault" :id="hintId" class="time-field__fault" role="alert">
      {{ FAULT }}
    </p>
  </div>
</template>

<style scoped>
.time-field__fault {
  color: var(--paper-pen);
  font: var(--paper-small);
}
</style>
