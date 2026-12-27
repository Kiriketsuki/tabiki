import {
  Capacitor,
  registerPlugin,
  type PluginListenerHandle,
} from '@capacitor/core'
import type { Router } from 'vue-router'
import { incomingFile } from '@/shared/incoming-file'
import { logger } from '@/shared/logger'

interface IncomingFile {
  /** Missing when the phone could not copy the file. */
  readonly address?: string
  readonly name: string
  readonly type: string
  readonly size: number
}

/** The part of the shell that copies the file: IncomingFilesPlugin.java and IncomingFilesPlugin.swift. */
interface IncomingFiles {
  addListener(
    event: 'file',
    listener: (file: IncomingFile) => void,
  ): Promise<PluginListenerHandle>
  /** Deletes all copies. The page has its own copy by then. */
  clear(): Promise<void>
}

const incomingFiles = registerPlugin<IncomingFiles>('IncomingFiles')

async function read({
  address,
  name,
  type,
  size,
}: IncomingFile): Promise<File> {
  if (!address) throw new Error('The phone could not copy the file.')
  const answer = await fetch(Capacitor.convertFileSrc(address))
  const file = new File([await answer.blob()], name, { type })
  if (file.size !== size) throw new Error('A part of the file is missing.')
  return file
}

const OPEN_FORM = '[role="dialog"], dialog[open]'
const LOOK_AGAIN_MS = 500

/** The question opens a new page, and an open form would lose its words. */
async function untilFormsAreClosed(): Promise<void> {
  if (!document.querySelector(OPEN_FORM)) return
  alert(
    'Close the open window first. Then Tabiki asks which booking gets the file.',
  )
  while (document.querySelector(OPEN_FORM))
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS))
}

/** Opens the question "Which booking gets this file?" for each file that arrives. */
export async function receiveFiles(router: Router): Promise<void> {
  await incomingFiles.addListener('file', (incoming) => {
    read(incoming)
      .then((file) => (incomingFile.value = file))
      .catch((error: unknown) => {
        logger.error('[incoming] the file did not arrive', error)
        incomingFile.value = undefined
      })
      .then(untilFormsAreClosed)
      .then(() => router.push({ name: 'open-file' }))
      .then(() => incomingFiles.clear())
      .catch((error: unknown) => {
        logger.error('[incoming] a copy of the file stays', error)
      })
  })
}
