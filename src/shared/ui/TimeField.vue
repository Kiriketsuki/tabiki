<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useFormCheck } from './form-checks'
import { SAVED_TIME } from './saved-time'

// The time field of a browser shows "11:50 pm" on many phones, so this one is
// a text field with a clock of 24 hours.
const props = defineProps<{
  modelValue: string
  label: string
  inputId: string
  /** The form itself finds a fault, such as an end before the start. */
  invalid?: boolean
  /** The ID of the message of the form about this field. */
  describedBy?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [time: string] }>()

const FAULT = 'Tabiki cannot read this time. Write it like 23:50.'
// Seconds and a zone stay out of sight. Other old text shows as a whole.
const shown = () => props.modelValue.match(SAVED_TIME)?.[1] ?? props.modelValue
const text = ref(shown())
const fault = ref(false)
const input = useTemplateRef<HTMLInputElement>('input')

// A value from outside replaces the text. The value of the text itself does not,
// so that nothing changes under the fingers of the person.
watch(
  () => props.modelValue,
  () => {
    if (readTime(text.value) === props.modelValue) return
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

/** The value follows the text at once, so that a button knows of the change. */
function follow(): void {
  fault.value = false
  const typed = text.value.trim()
  const time = typed === '' ? '' : readTime(typed)
  // A tap on a button does not take the focus in every browser, so no change
  // event comes first. The form must know of a wrong time while the person types.
  const wrong = time === null && text.value !== shown()
  input.value?.setCustomValidity(wrong ? FAULT : '')
  if (time !== null && (time === '' || time !== shown())) {
    emit('update:modelValue', time)
  }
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
  if (time !== shown()) emit('update:modelValue', time)
}

useFormCheck({
  isUsable: () => {
    commit()
    return !fault.value
  },
  // "7:" is no time yet, so the form got no value for it.
  hasTyped: () => text.value !== shown() && readTime(text.value) !== shown(),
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
      data-time-field
      :aria-invalid="fault || invalid ? true : undefined"
      :aria-describedby="fault ? hintId : describedBy"
      @input="follow"
      @change="commit"
      @invalid.prevent="fault = true"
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
