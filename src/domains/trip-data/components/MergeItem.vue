<script setup lang="ts">
interface ItemShape {
  id: string
  name: string
  type: string
  time_start?: string | null
  time_end?: string | null
  duration?: number | null
  category?: string | null
}

interface Props {
  item: ItemShape
  side: 'yours' | 'incoming'
  kept: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ toggle: [] }>()

const TYPE_COLORS: Record<string, string> = {
  activity: 'oklch(0.55 0.15 55 / 0.12)',
  meal: 'oklch(0.5 0.12 145 / 0.12)',
  transport: 'oklch(0.5 0.14 25 / 0.12)',
  stay: 'oklch(0.5 0.06 55 / 0.12)',
  shopping: 'oklch(0.55 0.14 280 / 0.12)',
  rest: 'oklch(0.5 0.08 230 / 0.12)',
}

function typeBg(type: string): string {
  return TYPE_COLORS[type] ?? 'oklch(0.5 0.04 75 / 0.10)'
}
</script>

<template>
  <div
    class="flex cursor-pointer items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] p-[var(--space-3)] transition-all duration-200 ease-in-out select-none"
    :style="{
      opacity: props.kept ? 1 : 0.4,
      background: props.kept ? typeBg(props.item.type) : 'transparent',
      boxShadow: props.kept
        ? '0 0 0 2px color-mix(in oklch, var(--color-accent-primary) 30%, transparent), var(--shadow-sm)'
        : 'none',
      fontFamily: 'var(--font-body)',
    }"
    role="checkbox"
    :aria-checked="props.kept"
    tabindex="0"
    @click="emit('toggle')"
    @keydown.enter="emit('toggle')"
    @keydown.space.prevent="emit('toggle')"
  >
    <!-- Side indicator dot -->
    <span
      class="shrink-0 size-2 rounded-full"
      :style="{
        background:
          props.side === 'yours'
            ? 'oklch(0.55 0.15 230)'
            : 'oklch(0.55 0.15 290)',
      }"
      :aria-label="props.side === 'yours' ? 'Your item' : 'Incoming item'"
    />

    <!-- Content -->
    <div class="min-w-0 flex-1">
      <div
        class="text-[length:var(--text-sm)] text-[var(--color-ink)] leading-snug"
        :class="{ 'line-through': !props.kept }"
      >
        {{ props.item.name }}
      </div>
      <div class="mt-0.5 flex flex-wrap items-center gap-[var(--space-2)]">
        <span
          v-if="props.item.time_start"
          class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
          :style="{ fontFamily: 'var(--font-mono)' }"
        >
          {{ props.item.time_start
          }}{{ props.item.time_end ? `–${props.item.time_end}` : '' }}
        </span>
        <span
          v-else-if="props.item.duration"
          class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
          :style="{ fontFamily: 'var(--font-mono)' }"
        >
          {{ props.item.duration }}min
        </span>
        <span
          class="rounded-[var(--radius-full)] bg-[color-mix(in_oklch,var(--color-accent-decorative)_15%,transparent)] px-[var(--space-2)] py-px text-[length:var(--text-xs)] text-[var(--color-accent-decorative)] capitalize"
        >
          {{ props.item.type }}
        </span>
        <span
          v-if="props.item.category"
          class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
        >
          {{ props.item.category }}
        </span>
      </div>
    </div>

    <!-- Side label tag -->
    <span
      class="shrink-0 rounded-[var(--radius-full)] px-[var(--space-2)] py-px text-[length:var(--text-xs)] font-medium"
      :style="{
        background:
          props.side === 'yours'
            ? 'oklch(0.55 0.15 230 / 0.15)'
            : 'oklch(0.55 0.15 290 / 0.15)',
        color:
          props.side === 'yours'
            ? 'oklch(0.45 0.15 230)'
            : 'oklch(0.45 0.15 290)',
      }"
    >
      {{ props.side === 'yours' ? 'yours' : 'incoming' }}
    </span>

    <!-- Toggle switch -->
    <button
      class="shrink-0 flex h-5 w-9 items-center rounded-full transition-colors duration-200"
      :style="{
        background: props.kept
          ? 'var(--color-accent-primary)'
          : 'var(--color-border)',
      }"
      :aria-label="props.kept ? 'Keep item' : 'Discard item'"
      tabindex="-1"
      @click.stop="emit('toggle')"
    >
      <span
        class="block size-4 rounded-full bg-white shadow-sm transition-transform duration-200"
        :style="{
          transform: props.kept ? 'translateX(18px)' : 'translateX(2px)',
        }"
      />
    </button>
  </div>
</template>
