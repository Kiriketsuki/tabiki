import { registerPlugin } from '@capacitor/core'

/**
 * What the phone can do with its own copy of the trips. `possible` is no promise,
 * because no phone tells an app if its backup is on.
 */
export type PhoneCopy = 'possible' | 'at-apple' | 'no-lock' | 'old-phone'

interface PhoneBackupState {
  /** The phone brought the trips back, and nobody read the words about it yet. */
  readonly wasRestored: boolean
  readonly copy: PhoneCopy
}

/** The part of the app that knows it: PhoneBackupPlugin.java and PhoneBackupPlugin.swift. */
interface PhoneBackup {
  state(): Promise<PhoneBackupState>
  /** The person read the words about the restored trips. */
  forgetRestore(): Promise<void>
}

const plugin = registerPlugin<PhoneBackup>('PhoneBackup')

export const phoneBackupState = (): Promise<PhoneBackupState> => plugin.state()

export const forgetRestore = (): Promise<void> => plugin.forgetRestore()
