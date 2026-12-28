<script setup lang="ts">
import { useId } from 'vue'

defineOptions({ inheritAttrs: false })
defineProps<{
  id?: string
  label: string
  help?: string
  error?: string
  hand?: boolean
}>()
const value = defineModel<string>({ required: true })
const uid = useId()
</script>

<template>
  <div class="paper-field">
    <label :for="id ?? uid">{{ label }}</label>
    <input
      :id="id ?? uid"
      v-model="value"
      v-bind="$attrs"
      :class="{ 'tabiki-hand': hand }"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="
        [$attrs['aria-describedby'], error || help ? uid + '-help' : undefined]
          .filter(Boolean)
          .join(' ') || undefined
      "
    />
    <small
      v-if="error || help"
      :id="uid + '-help'"
      :role="error ? 'alert' : undefined"
    >
      {{ error || help }}
    </small>
  </div>
</template>
