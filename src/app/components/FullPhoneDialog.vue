<script setup lang="ts">
import { inject, onBeforeUnmount, ref, shallowRef } from 'vue'
import { FULL_PHONE, SAVE_ADVICE } from '@/shared/db/storage-full'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import type { SavedMap } from '@/domains/map/services/saved-map'

const db = inject(DB_KEY, null)
const dialog = ref<HTMLDialogElement>()
const choices = shallowRef<{ map: SavedMap; label: string }[]>([])
const selected = ref(0)
const confirming = ref(false)
const busy = ref(false)
const result = ref('')

function open() {
  if (!dialog.value || dialog.value.open) return
  choices.value = []
  selected.value = 0
  confirming.value = false
  result.value = ''
  dialog.value.showModal()
  void loadMaps()
}

async function loadMaps() {
  try {
    const { savedMaps } = await import('@/domains/map/services/saved-map')
    const maps = await savedMaps()
    const trips = db && new TripRepository(db)
    choices.value = await Promise.all(
      maps.map(async (map) => {
        const trip = await trips?.findById(map.trip).catch(() => null)
        const date = new Date(map.savedAt).toLocaleDateString()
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

window.addEventListener('tabiki:storage-full', open)
onBeforeUnmount(() => window.removeEventListener('tabiki:storage-full', open))
</script>

<template>
  <!-- A trip form makes the app root inert while it is open. -->
  <Teleport to="body">
    <dialog
      ref="dialog"
      aria-labelledby="full-title"
      aria-describedby="full-advice"
      @keydown.stop
      @cancel="busy && $event.preventDefault()"
    >
      <h2 id="full-title">{{ result ? 'Saved map' : FULL_PHONE }}</h2>
      <p id="full-advice" role="status">{{ result || SAVE_ADVICE }}</p>
      <section v-if="choices.length && !result">
        <button v-if="!confirming" type="button" @click="confirming = true">
          Remove a saved map…
        </button>
        <template v-else>
          <label v-if="choices.length > 1">
            Saved map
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
            Remove this offline map? Your trip and pins will stay on this phone.
          </p>
        </template>
      </section>
      <footer>
        <button type="button" :disabled="busy" @click="dialog?.close()">
          {{ confirming && !result ? 'Keep map' : 'Back' }}
        </button>
        <button
          v-if="confirming && !result"
          class="remove"
          type="button"
          :disabled="busy"
          @click="remove"
        >
          Remove map
        </button>
      </footer>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog {
  margin: auto;
  width: min(26rem, calc(100% - var(--space-6)));
  max-height: calc(100dvh - var(--space-6));
  padding: var(--space-5);
  border: 0;
  border-radius: var(--radius-modal);
  background: var(--color-surface);
  color: var(--color-ink);
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: var(--color-scrim);
}
h2 {
  font: bold var(--text-2xl)/1.2 var(--font-display);
}
p {
  margin-top: var(--space-2);
}
section {
  border-top: 1px dashed var(--color-rule);
  margin-top: var(--space-4);
  padding-top: var(--space-3);
}
footer {
  display: flex;
  margin-top: var(--space-4);
  gap: var(--space-2);
  flex-wrap: wrap;
}
button,
select {
  width: 100%;
  min-height: var(--tap-target);
  border-radius: var(--radius-stamp);
  border: 1px solid currentColor;
  font-weight: 600;
  cursor: pointer;
  color: var(--color-accent-primary);
  padding: var(--space-2);
}
footer button {
  flex: 1 0 auto;
  width: auto;
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  border-color: transparent;
}
footer button:has(+ .remove) {
  color: var(--color-ink);
  background: transparent;
  border-color: currentColor;
}
.remove {
  background: var(--color-accent-danger);
}
</style>
