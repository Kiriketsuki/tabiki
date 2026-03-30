<script setup lang="ts">
const emit = defineEmits<{
  keepYours: []
  takeIncoming: []
  keepBoth: []
  reset: []
}>()
</script>

<template>
  <div class="flex flex-wrap items-center gap-[var(--space-2)]">
    <button
      class="rounded-[var(--radius-md)] border px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] transition-colors hover:bg-[color-mix(in_oklch,oklch(0.55_0.15_230)_10%,transparent)]"
      style="
        border-color: oklch(0.55 0.15 230);
        color: oklch(0.45 0.15 230);
        font-family: var(--font-body);
      "
      @click="emit('keepYours')"
    >
      Keep yours
    </button>

    <button
      class="rounded-[var(--radius-md)] border px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] transition-colors hover:bg-[color-mix(in_oklch,oklch(0.55_0.15_290)_10%,transparent)]"
      style="
        border-color: oklch(0.55 0.15 290);
        color: oklch(0.45 0.15 290);
        font-family: var(--font-body);
      "
      @click="emit('takeIncoming')"
    >
      Take incoming
    </button>

    <button
      class="rounded-[var(--radius-md)] bg-[var(--color-accent-primary)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] text-white transition-opacity hover:opacity-90"
      style="font-family: var(--font-body)"
      @click="emit('keepBoth')"
    >
      Keep both
    </button>

    <button
      class="rounded-[var(--radius-md)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] text-[var(--color-ink-dim)] transition-colors hover:text-[var(--color-ink)]"
      style="font-family: var(--font-body)"
      @click="emit('reset')"
    >
      Reset
    </button>
  </div>
</template>
