import { ref } from 'vue'
import { defineStore } from 'pinia'

export const usePinDropStore = defineStore('pin-drop', () => {
  const active = ref(false)

  function activate() {
    active.value = true
  }

  function deactivate() {
    active.value = false
  }

  return { active, activate, deactivate }
})
