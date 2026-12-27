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
      class="rounded-[var(--radius-stamp)] border px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] transition-colors hover:bg-[color-mix(in_oklch,var(--color-accent-info)_10%,transparent)]"
      style="
        border-color: var(--color-accent-info);
        color: var(--color-accent-info);
        font-family: var(--font-body);
      "
      @click="emit('keepYours')"
    >
      Keep yours
    </button>

    <button
      class="rounded-[var(--radius-stamp)] border px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] transition-colors hover:bg-[color-mix(in_oklch,var(--color-accent-decorative)_10%,transparent)]"
      style="
        border-color: var(--color-accent-decorative);
        color: var(--color-accent-decorative);
        font-family: var(--font-body);
      "
      @click="emit('takeIncoming')"
    >
      Take from the file
    </button>

    <button
      class="rounded-[var(--radius-stamp)] bg-[var(--color-accent-primary)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] text-on-accent transition-opacity hover:opacity-90"
      style="font-family: var(--font-body)"
      @click="emit('keepBoth')"
    >
      Keep both
    </button>

    <button
      class="rounded-[var(--radius-stamp)] px-[var(--space-4)] py-[var(--space-2)] text-[length:var(--text-sm)] text-[var(--color-ink-dim)] transition-colors hover:text-[var(--color-ink)]"
      style="font-family: var(--font-body)"
      @click="emit('reset')"
    >
      Start again
    </button>

    <p
      class="w-full text-[length:var(--text-sm)] text-[var(--color-ink)]"
      style="font-family: var(--font-body)"
    >
      These buttons set one day at a time. "Keep yours" leaves your day as it
      is. "Take from the file" replaces it with the day from the file. "Keep
      both" adds the stops from the file to yours. "Start again" goes back to
      your day.
    </p>
  </div>
</template>
