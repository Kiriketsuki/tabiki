<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from 'vue'
import DateField from '@/shared/ui/DateField.vue'
import { PaperButton, PaperField } from '@/shared/ui/paper'
import { isValid, parse } from 'date-fns'
import TimeField from './TimeField.vue'
import { useFormCheck } from './form-checks'

/**
 * A date with an optional time, as two fields. The saved value changes only
 * when the person changes one of them.
 */
const props = defineProps<{
  /** A trip file can hold a number here, such as 2350. */
  modelValue?: string | number
  label: string
  timeLabel: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const id = useId()

/** Older data holds a time alone, such as "19:00". */
const TIME_ALONE = /^\d{1,2}:\d{2}(:\d{2})?$/
function readParts(value: string) {
  if (TIME_ALONE.test(value)) return { date: '', time: value }
  const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](.*))?$/)
  return match && isValid(parse(match[1], 'yyyy-MM-dd', new Date()))
    ? { date: match[1], time: match[2] ?? '' }
    : null
}

// Other old text stays in a plain field, so a save keeps it. The choice is made
// once, so that the field does not change while the person types.
const asText = ref(
  typeof props.modelValue === 'number' ||
    (!!props.modelValue && readParts(props.modelValue) === null),
)
const text = computed(() => String(props.modelValue ?? ''))
const parts = computed(() => readParts(text.value) ?? { date: '', time: '' })
const added = ref(false)
const hasTime = computed(() => parts.value.time !== '' || added.value)

function setDate(date: string): void {
  const { date: old, time } = parts.value
  if (date === old) return
  emit('update:modelValue', date && time ? `${date}T${time}` : date)
}

function setTime(time: string): void {
  const { date } = parts.value
  added.value = true
  emit('update:modelValue', time ? `${date}T${time}` : date)
}

const dateField = useTemplateRef<InstanceType<typeof DateField>>('dateField')
useFormCheck(() => dateField.value?.commit() !== null)
</script>

<template>
  <PaperField
    v-if="asText"
    :label="label"
    :model-value="text"
    @update:model-value="emit('update:modelValue', String($event))"
  />
  <div v-else class="booking-when">
    <!-- Keep each label separate from the buttons in its calendar. -->
    <div class="paper-field booking-when__date">
      <label :for="id">{{ label }}</label>
      <DateField
        ref="dateField"
        :input-id="id"
        :label="label"
        :model-value="parts.date"
        optional
        @update:model-value="setDate"
      />
    </div>
    <TimeField
      v-if="hasTime && (parts.date || parts.time)"
      class="booking-when__time"
      :input-id="`${id}-time`"
      :label="timeLabel"
      :model-value="parts.time"
      @update:model-value="setTime"
    />
    <PaperButton
      v-else-if="parts.date"
      kind="quiet"
      class="booking-when__add"
      :aria-label="`Add a time to ${label}`"
      @click="added = true"
    >
      Add a time
    </PaperButton>
  </div>
</template>

<style scoped>
.booking-when {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--paper-unit) var(--paper-gap);
}

.booking-when__date {
  flex: 1 1 calc(var(--paper-hit) * 4);
  min-inline-size: 0;
}

.booking-when__time {
  flex: 0 1 calc(var(--paper-hit) * 2);
}

.booking-when__time :deep(input) {
  min-inline-size: 0;
}

/* The button stands on the line of the date, not beside its label. */
.booking-when__add {
  align-self: flex-end;
  padding-inline: 0;
}
</style>
