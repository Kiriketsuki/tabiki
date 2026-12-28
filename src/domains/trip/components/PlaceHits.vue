<script setup lang="ts">
import type { PlaceHit } from '../places/place-search'
import { whereIs } from '../places/place-words'

/** The answers of the list of places, in the same shape as the search on the map. */
defineProps<{ hits: readonly PlaceHit[] }>()
/** The English name follows a name in the language of the person. */
const wordsOf = ({ alias, place }: PlaceHit): string =>
  [alias && place.name, whereIs(place)].filter(Boolean).join(', ')
const emit = defineEmits<{ choose: [hit: PlaceHit] }>()
</script>

<template>
  <ul v-if="hits.length" class="paper-results" aria-label="Places">
    <li v-for="hit in hits" :key="`${hit.place.name} ${hit.place.lat}`">
      <button type="button" @click="emit('choose', hit)">
        <strong>{{ hit.alias ?? hit.place.name }}</strong>
        <small v-if="wordsOf(hit)">{{ wordsOf(hit) }}</small>
      </button>
    </li>
  </ul>
</template>
