<script setup lang="ts">
import { useId } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { StopCard, StopList } from '../today-screen'

defineProps<{ list: StopList }>()
const emit = defineEmits<{ open: [stop: StopCard] }>()
const titleId = useId()
</script>

<template>
  <section class="today-list" :aria-labelledby="titleId">
    <h2 :id="titleId" class="today-list__title">{{ list.title }}</h2>
    <ul>
      <li v-for="row in list.rows" :key="row.stop.id">
        <button
          type="button"
          class="today-row"
          :class="{ 'today-row--skipped': row.tag === 'Skipped' }"
          aria-haspopup="dialog"
          @click="emit('open', row.stop)"
        >
          <span v-if="row.time" class="today-row__time">{{ row.time }}</span>
          <FieldIcon :name="row.stop.kind" class="today-row__kind" />
          <span class="today-row__name">
            <bdi>{{ row.stop.name }}</bdi>
          </span>
          <span v-if="row.tag" class="today-row__tag">
            <FieldIcon v-if="row.tag === 'Fixed'" name="booking" />
            {{ row.tag }}
          </span>
          <FieldIcon name="next" class="today-row__open" />
        </button>
      </li>
    </ul>
  </section>
</template>
