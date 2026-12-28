<script setup lang="ts">
import { inject, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { rememberOpener } from '@/shared/ui/use-focus-return'
import { FULL_PHONE, SAVE_ADVICE } from '@/shared/db/storage-full'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { SavedMap } from '@/domains/map/services/saved-map'

const db = inject(DB_KEY, null)
const dialog = ref<HTMLDialogElement>()
/** A closed window stays out of the page, so no tap finds its hidden buttons. */
const isOpen = ref(false)
let giveFocusBack = () => {}
const choices = shallowRef<{ map: SavedMap; label: string }[]>([])
const selected = ref(0)
const confirming = ref(false)
const busy = ref(false)
const result = ref('')

async function open(): Promise<void> {
  if (isOpen.value) return
  giveFocusBack = rememberOpener()
  isOpen.value = true
  choices.value = []
  selected.value = 0
  confirming.value = false
  result.value = ''
  await nextTick()
  dialog.value?.showModal()
  void loadMaps()
}

async function loadMaps() {
  try {
    const [{ savedMaps }, { format }] = await Promise.all([
      import('@/domains/map/services/saved-map'),
      import('date-fns'),
    ])
    const maps = await savedMaps()
    const trips = db && new TripRepository(db)
    choices.value = await Promise.all(
      maps.map(async (map) => {
        const trip = await trips?.findById(map.trip).catch(() => null)
        const date = format(new Date(map.savedAt), 'EEE d MMM yyyy')
        return { map, label: (trip?.name ?? 'Saved map') + ' · ' + date }
      }),
    )
  } catch {
    // The warning still helps when the browser also blocks access to maps.
  }
}

async function remove() {
  const { map } = choices.value[selected.value]
  busy.value = true
  try {
    const { removeMap } = await import('@/domains/map/services/saved-map')
    if (!(await removeMap(map))) {
      result.value = 'The saved map changed. Tabiki kept the new copy.'
      return
    }
    window.dispatchEvent(
      new CustomEvent('tabiki:map-removed', { detail: map.cache }),
    )
    result.value = 'Map removed. Try your save again.'
  } catch {
    result.value =
      'Tabiki could not remove the map. Free space on your phone and try again.'
  } finally {
    busy.value = false
  }
}

function closed(): void {
  isOpen.value = false
  giveFocusBack()
}

const warn = () => void open()
window.addEventListener('tabiki:storage-full', warn)
onBeforeUnmount(() => window.removeEventListener('tabiki:storage-full', warn))
</script>

<template>
  <!-- A trip form makes the app root inert while it is open. -->
  <Teleport to="body">
    <dialog
      v-if="isOpen"
      ref="dialog"
      class="paper-window full-phone"
      aria-labelledby="full-title"
      aria-describedby="full-advice"
      @keydown.stop
      @cancel="busy && $event.preventDefault()"
      @close="closed"
    >
      <h2 id="full-title">{{ result ? 'Saved map' : FULL_PHONE }}</h2>
      <p id="full-advice" role="status">{{ result || SAVE_ADVICE }}</p>
      <section v-if="choices.length && !result">
        <button
          v-if="!confirming"
          type="button"
          class="paper-button"
          @click="confirming = true"
        >
          Remove a saved map…
        </button>
        <template v-else>
          <label v-if="choices.length > 1" class="paper-field">
            <span>Saved map</span>
            <select v-model="selected" :disabled="busy">
              <option
                v-for="(choice, index) in choices"
                :key="choice.map.cache"
                :value="index"
              >
                {{ choice.label }}
              </option>
            </select>
          </label>
          <strong v-else>{{ choices[0].label }}</strong>
          <p>
            Remove this saved map? Your trip and its stops stay on this phone.
          </p>
        </template>
      </section>
      <footer>
        <button
          type="button"
          class="paper-button"
          data-kind="primary"
          :disabled="busy"
          @click="dialog?.close()"
        >
          {{ confirming && !result ? 'Keep map' : 'Back' }}
        </button>
        <button
          v-if="confirming && !result"
          class="paper-button full-phone__remove"
          type="button"
          :disabled="busy"
          @click="remove"
        >
          <FieldIcon name="delete" />
          Remove map
        </button>
      </footer>
    </dialog>
  </Teleport>
</template>

<style scoped>
/* This message can come above another window, so it stands in the middle. */
.full-phone {
  --leaf-bottom: 0%;
  inset: 0;
  margin-block: auto;
  overflow: auto;
  overscroll-behavior: contain;
}

.full-phone footer {
  margin-block: var(--paper-gap);
}

.full-phone h2 {
  font: var(--paper-title);
}

.full-phone section {
  display: grid;
  gap: var(--paper-gap);
  padding-block: var(--paper-margin);
  border-block: var(--paper-line);
}

.full-phone footer button {
  flex: 1 0 auto;
}

/* The sign and the outline tell the two actions apart without the colour. */
.full-phone__remove:enabled {
  border-color: currentColor;
  color: var(--paper-pen);
}
</style>
