<script setup lang="ts">
import { computed } from 'vue';
import type { PersistedItem } from '../models/persisted';

interface DayInkStripProps {
  items: ReadonlyArray<PersistedItem>;
  dayStart?: number; // hour 0-24
  dayEnd?: number;
  pxPerHour?: number;
  now?: Date | string | null;
  selectedItemId?: string | null;
  dayLabel?: string;
}

const props = withDefaults(defineProps<DayInkStripProps>(), {
  dayStart: 6,
  dayEnd: 22,
  pxPerHour: 44,
  now: null,
  selectedItemId: null,
  dayLabel: '',
});

const emit = defineEmits<{
  (e: 'selectItem', id: string): void;
}>();

const STRIP_X = 28;
const RIGHT_PAD = 12;
const TOP_PAD = 16;
const BOTTOM_PAD = 24;

const spanHours = computed(() => Math.max(1, props.dayEnd - props.dayStart));

const heightPx = computed(
  () => spanHours.value * props.pxPerHour + TOP_PAD + BOTTOM_PAD,
);

const hourTicks = computed(() => {
  const ticks: Array<{ y: number; label: string }> = [];
  for (let h = props.dayStart; h <= props.dayEnd; h += 1) {
    const y = TOP_PAD + (h - props.dayStart) * props.pxPerHour;
    const hour = String(h).padStart(2, '0');
    ticks.push({ y, label: `${hour}:00` });
  }
  return ticks;
});

const categoryColor = (category?: string): string => {
  const c = (category ?? '').toLowerCase();
  if (c.includes('transport') || c.includes('transit')) return 'var(--color-accent-info)';
  if (c.includes('lodging') || c.includes('hotel') || c.includes('stay'))
    return 'var(--color-accent-decorative)';
  if (c.includes('food') || c.includes('meal') || c.includes('eat'))
    return 'var(--color-accent-primary)';
  if (c.includes('hike') || c.includes('outdoor') || c.includes('trail'))
    return 'var(--color-accent-success)';
  if (c.includes('warning') || c.includes('danger')) return 'var(--color-accent-danger)';
  return 'var(--color-accent-primary)';
};

const parseTime = (hhmm?: string): number | null => {
  if (!hhmm) return null;
  const match = /^([0-9]{1,2}):([0-9]{2})$/.exec(hhmm);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours + minutes / 60;
};

const hourToY = (hour: number): number =>
  TOP_PAD + (hour - props.dayStart) * props.pxPerHour;

interface Segment {
  id: string;
  name: string;
  y1: number;
  y2: number;
  color: string;
  dotY: number;
  selected: boolean;
  timeLabel: string;
  category: string;
}

const segments = computed<Segment[]>(() => {
  const out: Segment[] = [];
  for (const item of props.items) {
    const startHour = parseTime(item.time_start);
    if (startHour == null) continue;
    const duration = typeof item.duration === 'number' ? item.duration / 60 : null;
    const endHour =
      parseTime(item.time_end) ?? (duration != null ? startHour + duration : startHour + 0.5);
    const clampedStart = Math.max(props.dayStart, Math.min(props.dayEnd, startHour));
    const clampedEnd = Math.max(props.dayStart, Math.min(props.dayEnd, endHour));
    const y1 = hourToY(clampedStart);
    const y2 = Math.max(y1 + 6, hourToY(clampedEnd));
    out.push({
      id: item.id,
      name: item.name,
      y1,
      y2,
      dotY: y1,
      color: categoryColor(item.category ?? item.type),
      selected: props.selectedItemId === item.id,
      timeLabel: item.time_start ?? '',
      category: item.category ?? item.type,
    });
  }
  return out;
});

const nowY = computed((): number | null => {
  if (!props.now) return null;
  const d = typeof props.now === 'string' ? new Date(props.now) : props.now;
  if (Number.isNaN(d.getTime())) return null;
  const hour = d.getHours() + d.getMinutes() / 60;
  if (hour < props.dayStart || hour > props.dayEnd) return null;
  return hourToY(hour);
});

const widthPx = 280;

const handleSelect = (id: string) => emit('selectItem', id);
</script>

<template>
  <div class="day-ink-strip" :style="{ height: `${heightPx}px` }">
    <svg
      :width="widthPx"
      :height="heightPx"
      :viewBox="`0 0 ${widthPx} ${heightPx}`"
      role="img"
      :aria-label="dayLabel ? `Day ink strip — ${dayLabel}` : 'Day ink strip'"
      xmlns="http://www.w3.org/2000/svg"
    >
      <!-- Hour labels + ticks -->
      <g class="hour-axis">
        <line
          v-for="tick in hourTicks"
          :key="`tick-${tick.y}`"
          :x1="STRIP_X - 4"
          :x2="STRIP_X + 4"
          :y1="tick.y"
          :y2="tick.y"
          stroke="var(--color-rule)"
          stroke-width="0.5"
        />
        <text
          v-for="tick in hourTicks"
          :key="`label-${tick.y}`"
          :x="STRIP_X - 8"
          :y="tick.y + 3"
          text-anchor="end"
          font-family="JetBrains Mono, monospace"
          font-size="9"
          fill="var(--color-pencil)"
        >
          {{ tick.label }}
        </text>
      </g>

      <!-- Base ink line: single stroke top-to-bottom -->
      <line
        :x1="STRIP_X"
        :x2="STRIP_X"
        :y1="TOP_PAD"
        :y2="heightPx - BOTTOM_PAD"
        stroke="var(--color-ink)"
        stroke-width="1"
        stroke-linecap="round"
      />

      <!-- Category-tinted segments -->
      <g>
        <g
          v-for="seg in segments"
          :key="seg.id"
          class="segment"
          :class="{ 'segment--selected': seg.selected }"
          role="button"
          tabindex="0"
          :aria-label="`${seg.name} at ${seg.timeLabel}`"
          @click="handleSelect(seg.id)"
          @keydown.enter.prevent="handleSelect(seg.id)"
          @keydown.space.prevent="handleSelect(seg.id)"
        >
          <!-- invisible hit target -->
          <rect
            :x="STRIP_X - 14"
            :y="seg.y1 - 6"
            :width="widthPx - (STRIP_X - 14) - RIGHT_PAD"
            :height="Math.max(24, seg.y2 - seg.y1 + 12)"
            fill="transparent"
          />
          <!-- tinted segment line (3px, category color) -->
          <line
            :x1="STRIP_X"
            :x2="STRIP_X"
            :y1="seg.y1"
            :y2="seg.y2"
            :stroke="seg.color"
            stroke-width="3"
            stroke-linecap="round"
          />
          <!-- category dot at start -->
          <circle
            :cx="STRIP_X"
            :cy="seg.dotY"
            r="4"
            :fill="seg.color"
            stroke="var(--color-surface)"
            stroke-width="1.2"
          />
          <!-- name -->
          <text
            :x="STRIP_X + 12"
            :y="seg.dotY + 4"
            font-family="Georgia, 'Palatino Linotype', serif"
            font-size="13"
            fill="var(--color-ink)"
          >
            {{ seg.name }}
          </text>
          <!-- time -->
          <text
            v-if="seg.timeLabel"
            :x="STRIP_X + 12"
            :y="seg.dotY + 18"
            font-family="JetBrains Mono, monospace"
            font-size="10"
            fill="var(--color-pencil)"
          >
            {{ seg.timeLabel }}
          </text>
          <!-- selected marker -->
          <circle
            v-if="seg.selected"
            :cx="STRIP_X"
            :cy="seg.dotY"
            r="7"
            fill="none"
            stroke="var(--color-accent-primary)"
            stroke-width="1.2"
            stroke-dasharray="2 2"
          />
        </g>
      </g>

      <!-- NOW rule -->
      <g v-if="nowY != null" aria-label="Now">
        <line
          :x1="STRIP_X - 10"
          :x2="widthPx - RIGHT_PAD"
          :y1="nowY"
          :y2="nowY"
          stroke="var(--color-accent-danger)"
          stroke-width="1"
        />
        <circle
          :cx="STRIP_X"
          :cy="nowY"
          r="3.5"
          fill="var(--color-accent-danger)"
          stroke="var(--color-surface)"
          stroke-width="1"
        />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.day-ink-strip {
  width: 100%;
  max-width: 320px;
}

.day-ink-strip svg {
  display: block;
  overflow: visible;
}

.segment {
  cursor: pointer;
  outline: none;
}

.segment:focus-visible rect {
  fill: color-mix(in oklch, var(--color-accent-primary) 8%, transparent);
}

.segment:hover rect {
  fill: color-mix(in oklch, var(--color-accent-primary) 5%, transparent);
}
</style>
