<script setup lang="ts">
import { ref } from 'vue'
import { PaperButton, PaperField } from '@/shared/ui/paper'

const props = defineProps<{
  link: string
  /** The planner has nothing else to do now than to send the link. */
  isNext: boolean
}>()
const box = ref<HTMLElement>()
const message = ref('')

const select = () => box.value?.querySelector('input')?.select()

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.link)
    message.value = 'You copied the link.'
  } catch {
    // Some browsers refuse the clipboard. The person can still copy by hand.
    select()
    message.value = 'Copy the marked link.'
  }
}
</script>

<template>
  <div ref="box" class="share-link">
    <p>
      Send this link only to your group. Each person who has it can read the
      trip.
    </p>
    <PaperField
      :model-value="link"
      label="Link to the trip"
      readonly
      @focus="select"
    />
    <PaperButton :kind="isNext ? 'primary' : undefined" @click="copy">
      Copy link
    </PaperButton>
    <p role="status" class="share-link__message">{{ message }}</p>
  </div>
</template>

<style scoped>
.share-link {
  display: grid;
  gap: var(--paper-gap);
}

.share-link :deep(input) {
  text-overflow: ellipsis;
}

.share-link__message:empty {
  display: none;
}
</style>
