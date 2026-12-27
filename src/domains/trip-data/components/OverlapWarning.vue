<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'

interface OverlapEntry {
  itemA: string
  itemB: string
  overlapStart: string
  overlapEnd: string
}

interface Props {
  overlaps: OverlapEntry[]
}

const props = defineProps<Props>()
const expanded = ref(false)
</script>

<template>
  <div
    v-if="props.overlaps.length > 0"
    class="rounded-[var(--radius-paper)] p-[var(--space-2)]"
    style="
      background: color-mix(
        in oklch,
        var(--color-accent-danger) 8%,
        transparent
      );
      border: 1px solid var(--color-accent-danger);
    "
    role="alert"
    aria-live="polite"
  >
    <button
      class="flex w-full items-center gap-[var(--space-2)] text-left"
      :style="{
        fontFamily: 'var(--font-body)',
        fontSize: 'var(--text-xs)',
        color: 'var(--color-accent-danger)',
      }"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <span aria-hidden="true" class="shrink-0"
        ><FieldIcon name="warning"
      /></span>
      <span class="flex-1 font-medium">
        {{ props.overlaps.length }} time overlap{{
          props.overlaps.length === 1 ? '' : 's'
        }}
        detected
      </span>
      <span
        aria-hidden="true"
        class="shrink-0 transition-transform duration-(--motion-feedback)"
        :style="{ transform: expanded ? 'rotate(180deg)' : 'none' }"
        ><FieldIcon name="down"
      /></span>
    </button>

    <ul
      v-if="expanded"
      class="mt-[var(--space-2)] flex flex-col gap-[var(--space-1)] pl-[var(--space-5)]"
    >
      <li
        v-for="(overlap, i) in props.overlaps"
        :key="i"
        class="text-[length:var(--text-xs)]"
        :style="{ fontFamily: 'var(--font-body)', color: 'oklch(0.42 0.1 65)' }"
      >
        <span :style="{ fontFamily: 'var(--font-mono)' }"
          >{{ overlap.overlapStart }}–{{ overlap.overlapEnd }}</span
        >
        overlap between <strong>{{ overlap.itemA }}</strong> and
        <strong>{{ overlap.itemB }}</strong>
      </li>
    </ul>
  </div>
</template>
