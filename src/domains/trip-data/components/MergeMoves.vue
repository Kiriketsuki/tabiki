<script setup lang="ts">
import { PaperChoice } from '@/shared/ui/paper'
import type { MergePlan } from '@/domains/trip-data/types/import-types'
import type { MovedStop } from '@/domains/trip-data/services/moved-stops'
import { dayName, movedTexts } from '@/domains/trip-data/services/merge-words'

/** One decision for each stop that stands on another day in the file. */
const props = defineProps<{
  moves: readonly MovedStop[]
  plan: MergePlan
  isTaken: (move: MovedStop) => boolean
}>()
const emit = defineEmits<{ decide: [ownId: string, takesFileDay: boolean] }>()

const nameOf = (date: string): string => dayName(date, props.plan)
const optionsOf = ({ from, to }: MovedStop) => [
  { value: 'stay', label: `Stay on ${nameOf(from)}` },
  { value: 'move', label: `Move to ${nameOf(to)}` },
]
</script>

<template>
  <section class="moves" aria-label="Stops on another day">
    <div v-for="move in moves" :key="move.yours.id" class="moves__stop">
      <p :id="`moved-${move.yours.id}`">
        <bdi dir="auto">{{ move.yours.name }}</bdi>
        {{ `moved from ${nameOf(move.from)} to ${nameOf(move.to)}.` }}
      </p>
      <small v-if="movedTexts(move.yours, move.incoming)">
        Yours: <bdi>{{ movedTexts(move.yours, move.incoming) }}</bdi
        ><br />
        From the file: <bdi>{{ movedTexts(move.incoming, move.yours) }}</bdi>
      </small>
      <PaperChoice
        :model-value="isTaken(move) ? 'move' : 'stay'"
        :items="optionsOf(move)"
        :aria-labelledby="`moved-${move.yours.id}`"
        @update:model-value="emit('decide', move.yours.id, $event === 'move')"
      />
    </div>
  </section>
</template>

<style scoped>
.moves {
  display: grid;
  gap: var(--paper-margin);
}

.moves__stop {
  display: grid;
  gap: var(--paper-gap);
  overflow-wrap: anywhere;
}
</style>
