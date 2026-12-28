import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * What the phone can do with its own copy of the trips. `possible` is no promise,
 * because Android tells no app if its backup is on.
 */
export type PhoneCopy = 'possible' | 'no-lock' | 'old-phone'

interface PhoneBackupState {
  /** The phone brought the trips back, and nobody read the words about it yet. */
  readonly wasRestored: boolean
  readonly copy: PhoneCopy
}

/** The part of the Android app that knows it: PhoneBackupPlugin.java. */
interface PhoneBackup {
  state(): Promise<PhoneBackupState>
  forgetRestore(): Promise<void>
}

const plugin = registerPlugin<PhoneBackup>('PhoneBackup')

/** Gives nothing on an iPhone. Issue 438 brings its own part. */
export const phoneBackupState = async (): Promise<
  PhoneBackupState | undefined
> => (Capacitor.getPlatform() === 'android' ? plugin.state() : undefined)

export const forgetRestore = (): Promise<void> => plugin.forgetRestore()
