<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { logger } from '@/shared/logger'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperField } from '@/shared/ui/paper'
import { placeText, type DestinationDraft } from '../destination-drafts'
import { loadPlaces } from '../places/load-places'
import type { PlaceHit, PlaceList } from '../places/place-search'
import { countryName } from '../places/place-words'
import PlaceHits from './PlaceHits.vue'

/** Asks where a new trip goes. The places of the answer become its destinations. */
const goals = defineModel<readonly DestinationDraft[]>({ required: true })

const text = ref('')
const isAdding = ref(false)
const list = shallowRef<PlaceList>()
const root = useTemplateRef<HTMLElement>('root')

onMounted(async () => {
  try {
    list.value = await loadPlaces()
  } catch (reason) {
    // A person can still write the name of a place.
    logger.error('[places] the list did not load', reason)
  }
})

const isAsking = computed(() => goals.value.length === 0 || isAdding.value)
const hits = computed(() => list.value?.search(text.value) ?? [])

function choose({ place }: PlaceHit): void {
  goals.value = [
    ...goals.value,
    {
      key: crypto.randomUUID(),
      name: place.name,
      country: place.country,
      place: placeText(place),
    },
  ]
  text.value = ''
  isAdding.value = false
}

async function addAnother(): Promise<void> {
  isAdding.value = true
  await nextTick()
  root.value?.querySelector('input')?.focus()
}

function remove(key: string): void {
  goals.value = goals.value.filter((goal) => goal.key !== key)
}

/** The keyboard takes half of a phone, so the field goes to the top of the form. */
function makeRoom(): void {
  root.value
    ?.querySelector('input')
    ?.closest('.paper-field')
    ?.scrollIntoView?.({ block: 'start' })
}
// The form gets long enough to move only when it has the results.
watch(hits, ({ length }) => length && makeRoom(), { flush: 'post' })

/**
 * Takes the words that nobody chose from the list. The list decides when it has the
 * same name. Any other text stays a goal without a place on the map.
 */
function finish(): void {
  const name = text.value.trim()
  if (!name) return
  const [first] = hits.value
  if (first?.isExact) return choose(first)
  goals.value = [
    ...goals.value,
    { key: crypto.randomUUID(), name, country: '', place: '' },
  ]
  text.value = ''
  isAdding.value = false
}

/** "Done" on the keyboard must never turn the words of a person into another place. */
function onEnter(event: KeyboardEvent): void {
  // This key can end a Japanese, Chinese or Korean word. Safari says it only with 229.
  if (event.isComposing || event.keyCode === 229 || !text.value.trim()) return
  event.preventDefault()
  finish()
}
defineExpose({ finish, hasText: () => text.value.trim() !== '' })
</script>

<template>
  <div ref="root" class="goal-field">
    <ul v-if="goals.length" class="goal-field__goals">
      <li v-for="goal in goals" :key="goal.key">
        <FieldIcon name="pin" />
        <span>
          <strong>{{ goal.name }}</strong>
          <small v-if="!goal.place">Not on the map</small>
          <small v-else-if="goal.country">{{
            countryName(goal.country)
          }}</small>
        </span>
        <PaperButton
          kind="quiet"
          class="paper-edge"
          :aria-label="`Remove ${goal.name}`"
          @click="remove(goal.key)"
        >
          <FieldIcon name="close" />
        </PaperButton>
      </li>
    </ul>
    <PaperField
      v-if="isAsking"
      v-model="text"
      :label="goals.length ? 'Where else?' : 'Where to?'"
      type="search"
      inputmode="search"
      enterkeyhint="done"
      autocomplete="off"
      spellcheck="false"
      placeholder="City, island or region"
      @focus="makeRoom"
      @keydown.enter="onEnter"
    />
    <button v-else type="button" class="goal-field__more" @click="addAnother">
      Add another place
    </button>
    <PlaceHits :hits="hits" @choose="choose" />
  </div>
</template>

<style scoped>
.goal-field {
  display: grid;
}

.goal-field__goals + .paper-field {
  margin-block-start: var(--paper-gap);
}

.goal-field__goals li {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  min-block-size: var(--paper-hit);
}

.goal-field__goals span {
  display: grid;
  flex: 1;
  min-inline-size: 0;
}

.goal-field__goals small {
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.goal-field__more {
  justify-self: start;
  min-block-size: var(--paper-hit);
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}

/* The keyboard hides the lower half. This room lets the field move up to the top. */
@media (pointer: coarse) {
  .goal-field > .paper-results {
    min-block-size: calc(9 * var(--paper-hit));
    align-content: start;
  }
}
</style>
