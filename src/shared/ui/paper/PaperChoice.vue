<script setup lang="ts">
import { computed, ref } from 'vue'

const props = defineProps<{
  tabs?: boolean
  items: { value: string; label: string; panel?: string; disabled?: boolean }[]
}>()
const selected = defineModel<string>({ required: true })
const group = ref<HTMLElement>()
const enabled = computed(() => props.items.filter((item) => !item.disabled))
const current = computed(
  () =>
    enabled.value.find((item) => item.value === selected.value) ??
    enabled.value[0],
)

function move(event: KeyboardEvent) {
  if (!props.tabs) return
  const items = enabled.value
  const index = items.indexOf(current.value)
  const right = getComputedStyle(group.value!).direction === 'rtl' ? -1 : 1
  const keys: Record<string, number> = {
    ArrowRight: index + right,
    ArrowLeft: index - right,
    Home: 0,
    End: items.length - 1,
  }
  if (!Object.hasOwn(keys, event.key) || !items.length) return
  event.preventDefault()
  const next = (keys[event.key] + items.length) % items.length
  selected.value = items[next].value
  group.value
    ?.querySelectorAll<HTMLButtonElement>('button:enabled')
    [next]?.focus()
}
</script>

<template>
  <div
    ref="group"
    class="paper-choice"
    :role="tabs ? 'tablist' : 'group'"
    @keydown="move"
  >
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      :disabled="item.disabled"
      :role="tabs ? 'tab' : undefined"
      :aria-controls="item.panel"
      :aria-selected="tabs ? item === current : undefined"
      :aria-pressed="tabs ? undefined : selected === item.value"
      :tabindex="tabs && item !== current ? -1 : undefined"
      @click="selected = item.value"
    >
      {{ item.label }}
    </button>
  </div>
</template>
