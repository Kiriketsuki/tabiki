<script setup lang="ts">
import { nextTick, ref, shallowRef } from 'vue'
import { logger } from '@/shared/logger'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperField, PaperRow } from '@/shared/ui/paper'
import {
  placeText,
  readPlace,
  type DestinationDraft,
} from '../destination-drafts'
import { loadPlaces } from '../places/load-places'
import type { PlaceHit, PlaceList } from '../places/place-search'
import { countryName } from '../places/place-words'
import PlaceHits from './PlaceHits.vue'

const drafts = defineModel<readonly DestinationDraft[]>({ required: true })
const emit = defineEmits<{
  /** The focus goes back to the opener after the step with the map. */
  choose: [draft: DestinationDraft, opener: HTMLElement]
}>()

const openKey = ref<string>()
const checked = ref(false)
const root = ref<HTMLElement>()

const nameError = ({ name }: DestinationDraft) =>
  name.trim() ? undefined : 'Give this destination a name, or remove it.'
const placeError = ({ place }: DestinationDraft) =>
  readPlace(place) === null
    ? 'Type two numbers, for example 38.71, -9.14.'
    : undefined

function edit(key: string, part: Partial<DestinationDraft>): void {
  drafts.value = drafts.value.map((draft) =>
    draft.key === key ? { ...draft, ...part } : draft,
  )
}

const places = shallowRef<PlaceList>()
/** Offers the places of the list, and only a tap changes the destination. */
const hitsOf = ({ name, place }: DestinationDraft): readonly PlaceHit[] =>
  place ? [] : (places.value?.search(name) ?? [])

async function readPlaceList(): Promise<void> {
  try {
    places.value ??= await loadPlaces()
  } catch (reason) {
    // A person can still write the two numbers or use the map.
    logger.error('[places] the list did not load', reason)
  }
}

function take(key: string, { place }: PlaceHit): void {
  edit(key, {
    name: place.name,
    country: place.country,
    place: placeText(place),
  })
}

function toggle(key: string): void {
  openKey.value = openKey.value === key ? undefined : key
  if (openKey.value) void readPlaceList()
}

async function show(key: string, field = 'input'): Promise<void> {
  openKey.value = key
  void readPlaceList()
  await nextTick()
  root.value?.querySelector<HTMLElement>(field)?.focus()
}

function add(): void {
  const key = crypto.randomUUID()
  checked.value = false
  drafts.value = [...drafts.value, { key, name: '', country: '', place: '' }]
  void show(key)
}

async function remove(key: string): Promise<void> {
  drafts.value = drafts.value.filter((draft) => draft.key !== key)
  await nextTick()
  root.value?.querySelector<HTMLElement>('.destination-list__add')?.focus()
}

/** Opens the first destination that is not complete. True means that all are good. */
function check(): boolean {
  checked.value = true
  const wrong = drafts.value.find(
    (draft) => nameError(draft) || placeError(draft),
  )
  if (wrong) void show(wrong.key, '[aria-invalid=true]')
  return !wrong
}
defineExpose({ check })
</script>

<template>
  <section ref="root" class="destination-list" aria-label="Destinations">
    <h3>Destinations</h3>
    <ul>
      <li v-for="(draft, index) in drafts" :key="draft.key">
        <PaperRow
          :label="String(index + 1)"
          :name="draft.name || 'New destination'"
          :meta="draft.place ? countryName(draft.country) : 'Not on the map'"
          :aria-expanded="openKey === draft.key"
          @click="toggle(draft.key)"
        />
        <div
          v-if="openKey === draft.key"
          class="destination-list__fields paper-fields"
        >
          <PaperField
            :model-value="draft.name"
            label="Name"
            type="text"
            autocomplete="off"
            :error="checked ? nameError(draft) : undefined"
            @update:model-value="edit(draft.key, { name: $event })"
          />
          <PlaceHits :hits="hitsOf(draft)" @choose="take(draft.key, $event)" />
          <PaperField
            :model-value="draft.country"
            label="Country"
            type="text"
            autocomplete="off"
            @update:model-value="edit(draft.key, { country: $event })"
          />
          <PaperField
            :model-value="draft.place"
            label="Place on the map"
            type="text"
            autocomplete="off"
            placeholder="for example 38.71, -9.14"
            :help="
              draft.place
                ? undefined
                : 'You can leave this empty. Or copy the two numbers from a map app.'
            "
            :error="checked ? placeError(draft) : undefined"
            @update:model-value="edit(draft.key, { place: $event })"
          />
          <PaperButton
            @click="emit('choose', draft, $event.currentTarget as HTMLElement)"
          >
            <FieldIcon name="map" /> Choose on the map
          </PaperButton>
          <PaperButton
            kind="quiet"
            :aria-label="`Remove ${draft.name || 'this destination'}`"
            @click="remove(draft.key)"
          >
            <FieldIcon name="delete" /> Remove
          </PaperButton>
        </div>
      </li>
    </ul>
    <PaperButton class="destination-list__add paper-signs" @click="add">
      <FieldIcon name="add" /> Add a destination
    </PaperButton>
  </section>
</template>

<style scoped>
.destination-list {
  display: grid;
  gap: var(--paper-gap);
}

.destination-list h3 {
  color: inherit;
  font: var(--paper-small);
  font-weight: 700;
}

.destination-list__fields {
  padding-block: var(--paper-gap) var(--paper-margin);
}

/* The number needs little room, and the name of a country stays on one line. */
.destination-list :deep(.paper-row) {
  grid-template-columns:
    var(--paper-margin) minmax(0, 1fr) fit-content(60%)
    var(--paper-margin);
}
</style>
