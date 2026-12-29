<script setup lang="ts">
import { computed, inject, ref, useId } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { isPhoneApp } from '@/shared/phone-app'
import { PaperButton, PaperMessage, PaperWindow } from '@/shared/ui/paper'
import { makeReport, NOTE_LIMIT, withNote } from '../report'
import { canShareReport, saveReport, shareReport } from '../report-file'

defineProps<{ disabled?: boolean }>()
const db = inject(DB_KEY, null)
const id = useId()
const draft = ref<{
  text: string
  note: string
  share: boolean
  busy: boolean
  error: string
}>()
const preview = computed(() =>
  draft.value ? withNote(draft.value.text, draft.value.note) : '',
)

async function open() {
  draft.value = {
    text: '',
    note: '',
    share: canShareReport(),
    busy: false,
    error: '',
  }
  // A slow answer belongs to this window only. Closing it forgets the note.
  const current = draft.value
  current.text = await makeReport(db)
}

// Browsers can centre a long file when Tab reaches it. Start at the first line.
function startReading(event: FocusEvent) {
  const file = event.currentTarget
  if (file instanceof HTMLElement && file.matches(':focus-visible'))
    file.scrollIntoView({ block: 'start', behavior: 'instant' })
}

async function giveFile() {
  const current = draft.value
  if (!current?.text || current.busy) return
  current.busy = true
  current.error = ''
  try {
    if (current.share) await shareReport(preview.value)
    else saveReport(preview.value)
  } catch {
    if (current.share && !isPhoneApp()) {
      current.share = false
      current.error =
        'Tabiki could not share the report. Save the file and send it later.'
    } else {
      current.error =
        'Tabiki could not make the file. Check the space on your device and try again.'
    }
  } finally {
    current.busy = false
  }
}
</script>

<template>
  <PaperButton :disabled="disabled" aria-haspopup="dialog" @click="open"
    >Make a report</PaperButton
  >
  <Teleport to="body">
    <PaperWindow
      v-if="draft"
      open
      title="Make a report"
      @close="draft = undefined"
    >
      <div class="paper-field">
        <label :for="id">What happened?</label>
        <textarea
          :id="id"
          v-model="draft.note"
          :aria-describedby="id + '-help'"
          :maxlength="NOTE_LIMIT"
          :disabled="draft.busy"
          rows="2"
          dir="auto"
          autocomplete="off"
          spellcheck="false"
        />
        <small :id="id + '-help'"
          >You can leave this blank. Please leave out names and booking
          codes.</small
        >
      </div>
      <!-- Let a person scroll through the file with the keys before saving it. -->
      <p v-if="!draft.text" role="status">Tabiki is making the report…</p>
      <div
        v-else
        role="region"
        aria-label="Report file"
        tabindex="0"
        class="whitespace-pre-wrap"
        @focus="startReading"
      >
        {{ preview }}
      </div>
      <template #actions>
        <PaperMessage v-if="draft.error" kind="alert">{{
          draft.error
        }}</PaperMessage>
        <PaperButton
          class="w-full"
          kind="primary"
          :disabled="!draft.text"
          :busy="draft.busy"
          @click="giveFile"
        >
          {{ draft.share ? 'Share the report' : 'Save the file' }}
        </PaperButton>
      </template>
    </PaperWindow>
  </Teleport>
</template>
