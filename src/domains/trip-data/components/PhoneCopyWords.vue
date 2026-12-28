<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { logger } from '@/shared/logger'
import { phoneBackupState, type PhoneCopy } from '@/shared/phone-backup'

/** Each sentence must be true for this phone, so none of them promises a copy. */
const WORDS: Readonly<Record<PhoneCopy, string>> = {
  possible:
    'If the backup of your phone is on, it can also save your trips, but not your tickets.',
  // https://support.apple.com/en-us/102651 says who holds the key.
  'at-apple':
    'If the backup of your iPhone is on, it can also save your trips, but not your tickets. Apple holds the key of a normal iCloud backup and can open it. With Advanced Data Protection, only your own devices can.',
  'no-lock':
    'This phone has no screen lock, so its own backup leaves out your trips. Save a backup here.',
  'old-phone':
    'The backup of this phone leaves out your trips, because it cannot lock them. Save a backup here.',
}

const copy = ref<PhoneCopy>()
onMounted(async () => {
  try {
    copy.value = (await phoneBackupState()).copy
  } catch (reason) {
    logger.error('[backup] the phone does not tell about its copy', reason)
  }
})
</script>

<template>
  <p v-if="copy">{{ WORDS[copy] }}</p>
</template>
