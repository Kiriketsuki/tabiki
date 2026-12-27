<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue'

defineProps<{ busy: boolean }>()
const emit = defineEmits<{ save: [code: string] }>()

const code = ref('')
const typed = computed(() => code.value.trim())
const field = useTemplateRef<HTMLInputElement>('field')
onMounted(() => field.value?.focus())
</script>

<template>
  <form
    class="rounded-3xl border border-border bg-card p-5 shadow-sm"
    @submit.prevent="typed && emit('save', typed)"
  >
    <label class="block space-y-1">
      <span class="text-sm font-medium text-ink">Booking code</span>
      <input
        ref="field"
        v-model="code"
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
        class="w-full rounded-xl border border-edge px-3 py-2 text-sm"
      />
    </label>
    <button
      type="submit"
      :disabled="busy || !typed"
      class="mt-3 rounded-xl bg-accent-primary px-4 py-2 text-sm font-medium text-on-accent disabled:cursor-not-allowed disabled:opacity-60"
    >
      Save code
    </button>
  </form>
</template>
