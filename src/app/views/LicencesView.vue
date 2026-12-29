<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  PaperButton,
  PaperField,
  PaperFold,
  PaperSheet,
  PaperTitle,
} from '@/shared/ui/paper'
import { phoneLicences, type Notice } from '../phone-licences'

const router = useRouter()
const top = ref<HTMLElement>()
const parts = shallowRef<Notice[]>()
const failed = ref(false)
const query = ref('')
const matches = computed(() => {
  const find = query.value.trim().toLowerCase()
  return parts.value?.filter(({ name, version, licence }) =>
    `${name} ${version} ${licence}`.toLowerCase().includes(find),
  )
})

function backToSettings() {
  if (router.options.history.state['back'] === '/settings') router.back()
  else void router.replace('/settings')
}

onMounted(async () => {
  top.value?.scrollIntoView?.()
  top.value?.querySelector('button')?.focus({ preventScroll: true })
  try {
    parts.value = await phoneLicences()
  } catch {
    failed.value = true
  }
})
</script>

<template>
  <PaperSheet class="licences" follow-focus>
    <div ref="top">
      <PaperButton kind="quiet" @click="backToSettings">
        <FieldIcon name="back" /> Back to Settings
      </PaperButton>
    </div>
    <PaperTitle
      title="Open source licences"
      detail="Choose a part to read its licence."
    />
    <p v-if="failed" role="alert">
      Tabiki could not read the licences. Go back to Settings and try again.
    </p>
    <template v-else-if="matches">
      <PaperField
        v-model="query"
        label="Find a part or licence"
        type="search"
      />
      <small role="status">
        <template v-if="!matches.length">No part matches your search.</template>
        <template v-else-if="matches.length === 1">1 part</template>
        <template v-else>{{ matches.length }} parts</template>
      </small>
      <ul>
        <li v-for="part in matches" :key="part.id">
          <PaperFold
            v-slot="{ open }"
            :label="part.name"
            :detail="`${part.version} · ${part.licence}`"
          >
            <p v-if="open" class="licences__terms">{{ part.terms }}</p>
          </PaperFold>
        </li>
      </ul>
    </template>
    <p v-else role="status">Opening the licences.</p>
  </PaperSheet>
</template>

<style scoped>
.licences {
  max-inline-size: calc(14 * var(--paper-hit));
  padding-block-end: var(--paper-section);
}

.licences .paper-button {
  padding-inline: 0;
}

.licences__terms {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding-block: var(--paper-margin);
  border-block-end: var(--paper-fold);
}
</style>
