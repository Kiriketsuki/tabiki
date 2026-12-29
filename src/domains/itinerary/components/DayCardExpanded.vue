<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperMessage } from '@/shared/ui/paper'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import {
  computed,
  nextTick,
  ref,
  useTemplateRef,
  type ComponentPublicInstance,
} from 'vue'
import { useDayMapSpace } from '../composables/use-day-map'
import { useStripSize } from '../composables/use-strip-size'
import { useStuckHeading } from '../composables/use-stuck-heading'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { stopsInOrder } from '../utils/stop-order'
import { dayWords } from '@/shared/date-words'
import { dayName } from '../utils/day-name'
import DayWordsWindow from './DayWordsWindow.vue'
import ItemRow from './ItemRow.vue'

const props = defineProps<{
  day: PersistedDay
  items: readonly PersistedItem[]
  isToday?: boolean
  nextItemId?: string
  nowItemIds?: readonly string[]
}>()

const emit = defineEmits<{
  toggle: []
  'create-item': [dayId: string]
  'select-item': [item: PersistedItem]
}>()

const readOnly = useTripReadOnly()

const mapSpace = useTemplateRef<HTMLElement>('mapSpace')
const heading = useStuckHeading(
  useTemplateRef<HTMLElement>('line'),
  useTemplateRef<HTMLElement>('title'),
)
const stripSize = useStripSize(mapSpace, () => heading.value.stuckPx)
const stripDayId = useDayMapSpace(
  mapSpace,
  useTemplateRef<HTMLElement>('marginSpace'),
)
const isStrip = computed(() => stripDayId.value === props.day.id)

const label = computed(() => `Day ${props.day.day_number}`)
const name = computed(() => dayName(props.day))
/** Three lines of tape hold words only. The window shows the empty lines too. */
const tapeText = computed(() => props.day.body.trim().replace(/\n\s*\n/g, '\n'))
const hasNotes = computed(() => tapeText.value !== '')
const isWindowOpen = ref(false)
const start = ref<'name' | 'note'>('name')
const rename = useTemplateRef<HTMLButtonElement>('rename')
const tape = useTemplateRef<HTMLButtonElement>('tape')
const addNote = useTemplateRef<ComponentPublicInstance>('addNote')

function openWords(field: 'name' | 'note'): void {
  start.value = field
  isWindowOpen.value = true
}

async function closeWords(): Promise<void> {
  isWindowOpen.value = false
  await nextTick()
  // Safari gives a tapped button no focus, and a save can swap the tape and its button.
  const note = tape.value ?? (addNote.value?.$el as HTMLElement | undefined)
  const target = start.value === 'name' ? rename.value : note
  target?.focus({ preventScroll: true })
}

const stops = computed(() => stopsInOrder(props.items))
const nextIndex = computed(() =>
  stops.value.findIndex((item) => item.id === props.nextItemId),
)
const isNow = (id: string): boolean => props.nowItemIds?.includes(id) ?? false

function markOf(id: string, index: number): 'next' | 'past' | undefined {
  if (index === nextIndex.value) return 'next'
  return index < nextIndex.value && !isNow(id) ? 'past' : undefined
}
</script>

<template>
  <div
    class="open-day"
    :data-day-id="day.id"
    :aria-current="isToday ? 'date' : undefined"
  >
    <div
      ref="line"
      class="open-day__line"
      :class="{ 'open-day__line--long': heading.scrollDate }"
      :data-day-heading="heading.scrollDate ? undefined : ''"
    >
      <p class="open-day__when">
        <strong v-if="isToday" class="open-day__today">Today</strong>
        <strong>{{ label }}</strong>
        <span>{{ dayWords(day.date) }}</span>
      </p>
      <PaperButton
        kind="quiet"
        class="paper-edge"
        aria-label="Close this day"
        aria-expanded="true"
        data-day-toggle
        @click="emit('toggle')"
      >
        <FieldIcon name="up" />
      </PaperButton>
    </div>
    <header
      ref="title"
      class="open-day__head"
      :class="{ 'open-day__head--long': heading.isLong }"
      :style="{ insetBlockStart: `${heading.linePx}px` }"
      :data-focus-inset="heading.isLong ? heading.stuckPx : undefined"
      :data-day-heading="heading.isLong ? undefined : ''"
    >
      <div class="open-day__name">
        <h2
          v-if="name || !readOnly"
          class="open-day__title"
          :class="{ 'tabiki-hand': name }"
        >
          <bdi v-if="readOnly" dir="auto">{{ name }}</bdi>
          <button
            v-else
            ref="rename"
            type="button"
            class="open-day__rename"
            :class="{ 'open-day__rename--empty': !name }"
            aria-haspopup="dialog"
            @click="openWords('name')"
          >
            <bdi dir="auto">{{ name || 'Name this day' }}</bdi
            >&nbsp;<FieldIcon name="builder" />
            <span v-if="name" class="sr-only">Edit</span>
          </button>
        </h2>
      </div>
      <PaperButton
        v-if="!readOnly"
        kind="quiet"
        class="paper-edge"
        aria-label="Add stop"
        @click="emit('create-item', day.id)"
      >
        <FieldIcon name="add" />
      </PaperButton>
    </header>

    <button
      v-if="hasNotes"
      ref="tape"
      type="button"
      class="paper-note tabiki-hand open-day__notes"
      :data-focus-inset="heading.stuckPx"
      aria-haspopup="dialog"
      @click="openWords('note')"
    >
      <span class="open-day__note" dir="auto">{{ tapeText }}</span>
    </button>

    <div
      class="open-day__way"
      :class="{ 'open-day__way--strip': isStrip }"
      :data-focus-inset="heading.stuckPx"
    >
      <div
        v-if="isStrip"
        ref="mapSpace"
        class="open-day__map"
        :style="stripSize"
      />
      <ol v-if="stops.length > 0" class="open-day__stops">
        <li v-for="(item, index) in stops" :key="item.id">
          <ItemRow
            :item="item"
            :number="index + 1"
            :mark="markOf(item.id, index)"
            :is-now="isNow(item.id)"
            @select="emit('select-item', $event)"
          />
        </li>
      </ol>
      <PaperMessage v-else kind="empty">
        <FieldIcon name="empty" /> No stops on this day yet
      </PaperMessage>
    </div>
    <div v-if="isStrip" ref="marginSpace" class="open-day__margin" />
    <PaperButton
      v-if="!hasNotes && !readOnly"
      ref="addNote"
      kind="quiet"
      class="open-day__add-note"
      aria-haspopup="dialog"
      @click="openWords('note')"
    >
      Add a note
    </PaperButton>
    <!-- A closed window would leave a hidden Save in the page for each open day. -->
    <DayWordsWindow
      v-if="isWindowOpen"
      open
      :day="day"
      :start="start"
      @close="closeWords"
    />
  </div>
</template>

<style scoped>
.open-day {
  padding-block-end: var(--paper-margin);
  border-block-end: var(--paper-line);
}

/* The heading stays while the stops of a long day pass below it. */
.open-day__line,
.open-day__head {
  position: sticky;
  inset-block-start: 0;
  z-index: 2;
  background: var(--paper-bg);
}

.open-day__head {
  padding-block-end: var(--paper-gap);
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
}

/* Let the title scroll first. Let the date scroll too if it hides the stops. */
.open-day__line--long,
.open-day__head--long {
  position: static;
}

.open-day__name {
  flex: 1;
  min-width: 0;
}

.open-day__line {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
}

.open-day__when {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-gap);
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.open-day__when > strong {
  color: var(--paper-ink);
}

.open-day__when > .open-day__today {
  color: var(--paper-pen);
}

.open-day__title {
  font: var(--paper-title);
  font-family: var(--paper-hand);
  font-weight: 400;
  color: inherit;
  text-wrap: balance;
}

.open-day__way--strip {
  display: grid;
  /* With larger text the words need more of the line than the map. */
  grid-template-columns: minmax(0, 2fr) minmax(
      min(var(--paper-words), 75%),
      3fr
    );
  gap: var(--paper-margin);
}

/* The map comes a moment later, so its frame and its margin wait here. */
.open-day__map:empty {
  border: var(--paper-frame);
  background: var(--paper-panel);
}

.open-day__margin {
  min-height: var(--map-margin);
}

/* The whole way stays in sight while the list scrolls beside it. */
.open-day__map {
  position: sticky;
  align-self: start;
  height: 100%;
}

.open-day__rename {
  max-width: 100%;
  min-height: var(--paper-hit);
  color: inherit;
  font: inherit;
  text-align: start;
  text-wrap: inherit;
  cursor: pointer;
}

.open-day__rename > svg {
  display: inline-block;
  vertical-align: middle;
  width: var(--space-5);
  height: var(--space-5);
  color: var(--paper-quiet);
}

.open-day__rename--empty {
  color: var(--paper-quiet);
  font: var(--paper-text);
}

.open-day__notes {
  display: block;
  width: 100%;
  min-height: var(--paper-hit);
  margin-block-end: var(--paper-margin);
  font: var(--paper-text);
  font-family: var(--paper-hand);
  cursor: pointer;
}

/* The tape is short. A tap opens the rest of a long note. */
.open-day__note {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow-wrap: anywhere;
}

.open-day__add-note {
  padding-inline: 0;
  color: var(--paper-quiet);
}

.open-day__stops {
  list-style: none;
  padding: 0;
}
</style>
