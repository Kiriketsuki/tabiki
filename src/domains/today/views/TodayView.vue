<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { phoneTimeZone } from '@/shared/clock'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import NextStop from '../components/NextStop.vue'
import SmallMap from '../components/SmallMap.vue'
import StopList from '../components/StopList.vue'
import StopSheet from '../components/StopSheet.vue'
import TodaySheet from '../components/TodaySheet.vue'
import { useNow } from '../composables/use-now'
import { useSavedTrip } from '../composables/use-saved-trip'
import { describeToday } from '../today-screen'
import type { StopCard } from '../today-screen'
import '../components/today.css'

const { params } = useRoute()
const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug

const saved = useSavedTrip(slug)
const now = useNow()
const screen = computed(() =>
  saved.value.status === 'ready'
    ? describeToday(saved.value.trip, now.value, phoneTimeZone())
    : undefined,
)

const openStop = ref<StopCard | null>(null)
const notesOpen = ref(false)
</script>

<template>
  <div v-if="screen" class="today">
    <header class="today__top">
      <h1 class="today__day">{{ screen.day }}</h1>
      <RouterLink
        class="today__plan"
        :to="{
          name: 'trip-detail',
          params: { slug },
          query: { day: 'today' },
        }"
      >
        Plan
        <FieldIcon name="next" />
      </RouterLink>
    </header>

    <div class="today__body">
      <button
        v-for="{ label, stop } in screen.current"
        :key="stop.id"
        type="button"
        class="today-current"
        aria-haspopup="dialog"
        @click="openStop = stop"
      >
        <span>
          {{ label }}
          <bdi class="today-current__name">{{ stop.name }}</bdi>
          <span v-if="stop.booking?.code" class="today-current__code">
            {{ stop.booking.code }}
          </span>
        </span>
        <FieldIcon name="next" />
      </button>

      <p v-if="screen.headline" class="today__headline">
        {{ screen.headline }}
      </p>
      <NextStop
        v-if="screen.next"
        :key="screen.next.id"
        :label="screen.label"
        :stop="screen.next"
        :slug="slug"
        :notes-title="screen.notes?.title"
        @open-notes="notesOpen = true"
      />
      <RouterLink
        v-if="!screen.next"
        class="today-link"
        :to="{ name: 'trip-detail', params: { slug } }"
      >
        See the whole trip
      </RouterLink>
      <SmallMap
        v-if="screen.next"
        :next="screen.next"
        :current="screen.current[0]?.stop"
        :slug="slug"
      />
      <StopList
        v-for="list in screen.lists"
        :key="list.title"
        :list="list"
        @open="openStop = $event"
      />
    </div>

    <p v-if="screen.zoneNote" class="today__foot">{{ screen.zoneNote }}</p>

    <StopSheet
      v-if="openStop"
      :stop="openStop"
      :slug="slug"
      @close="openStop = null"
    />
    <TodaySheet
      v-if="notesOpen && screen.notes"
      :title="screen.notes.title"
      @close="notesOpen = false"
    >
      <p class="today-sheet__notes" tabindex="0">{{ screen.notes.text }}</p>
    </TodaySheet>
  </div>

  <div v-else-if="saved.status === 'loading'" class="today" aria-busy="true" />
  <div v-else class="today today__error" role="alert">
    <h1>This trip did not open</h1>
    <p v-if="saved.status === 'missing'">
      A link opens only a trip that is saved on this device.
    </p>
    <p v-else>
      The app could not read the trip. Close the app and open it again.
    </p>
    <RouterLink class="today-button" to="/">See all trips</RouterLink>
  </div>
</template>
