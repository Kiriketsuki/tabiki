<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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
  activity: 'color-mix(in oklch, var(--compass) 12%, transparent)',
  meal: 'color-mix(in oklch, var(--trail) 12%, transparent)',
  transport: 'color-mix(in oklch, var(--seal) 12%, transparent)',
  stay: 'color-mix(in oklch, var(--leather) 12%, transparent)',
  shopping: 'color-mix(in oklch, var(--plan-ink) 12%, transparent)',
  rest: 'color-mix(in oklch, var(--color-accent-decorative) 10%, transparent)',
}

function typeBg(type: string): string {
  return (
    TYPE_COLORS[type] ??
    'color-mix(in oklch, var(--color-accent-decorative) 10%, transparent)'
  )
}
</script>

<template>
  <div
    class="flex cursor-pointer items-center gap-[var(--space-2)] rounded-[var(--radius-paper)] p-[var(--space-3)] transition-all duration-(--motion-panel) ease-(--ease-standard) select-none"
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
            ? 'var(--color-accent-info)'
            : 'var(--color-accent-decorative)',
      }"
      :aria-label="props.side === 'yours' ? 'Your stop' : 'Stop from the file'"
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
        <!-- Side label tag -->
        <span
          class="shrink-0 rounded-[var(--radius-full)] px-[var(--space-2)] py-px text-[length:var(--text-xs)] font-medium"
          :style="{
            background:
              props.side === 'yours'
                ? 'color-mix(in oklch, var(--color-accent-info) 15%, transparent)'
                : 'color-mix(in oklch, var(--color-accent-decorative) 15%, transparent)',
            color:
              props.side === 'yours'
                ? 'var(--color-accent-info)'
                : 'var(--color-accent-decorative)',
          }"
        >
          {{ props.side === 'yours' ? 'yours' : 'from the file' }}
        </span>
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
          {{ props.item.duration }} min
        </span>
        <span
          class="rounded-[var(--radius-full)] bg-[color-mix(in_oklch,var(--color-accent-decorative)_15%,transparent)] px-[var(--space-2)] py-px text-[length:var(--text-xs)] text-[var(--color-accent-decorative)] capitalize"
        >
          <FieldIcon :name="props.item.type" /> {{ props.item.type }}
        </span>
        <span
          v-if="props.item.category"
          class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)]"
        >
          {{ props.item.category }}
        </span>
      </div>
    </div>

    <!-- Toggle switch -->
    <button
      class="shrink-0 flex h-5 w-9 items-center rounded-full border border-edge transition-colors duration-(--motion-panel)"
      :style="{
        background: props.kept
          ? 'var(--color-accent-primary)'
          : 'var(--color-border)',
      }"
      :aria-label="props.kept ? 'Keep this stop' : 'Leave this stop out'"
      tabindex="-1"
      @click.stop="emit('toggle')"
    >
      <span
        class="block size-4 rounded-full shadow-sm transition-transform duration-(--motion-panel)"
        :class="props.kept ? 'bg-card' : 'bg-ink-dim'"
        :style="{
          transform: props.kept ? 'translateX(18px)' : 'translateX(2px)',
        }"
      />
    </button>
  </div>
</template>
