import {
  Capacitor,
  registerPlugin,
  type PluginListenerHandle,
} from '@capacitor/core'
import type { Router } from 'vue-router'
import {
  addWaitingFile,
  reportFailedFile,
  savingFile,
  waitingFiles,
} from '@/shared/incoming-file'
import { logger } from '@/shared/logger'
import { openParts } from '@/shared/top-part'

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
  /** Deletes this copy. The page has its own copy by then. */
  clear(call: { readonly address: string }): Promise<void>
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

async function take(router: Router, incoming: IncomingFile): Promise<void> {
  try {
    addWaitingFile(await read(incoming))
  } catch (error) {
    logger.error('[incoming] the file did not arrive', error)
    reportFailedFile(true)
  }
  const { address } = incoming
  if (address) {
    incomingFiles.clear({ address }).catch((error: unknown) => {
      logger.error('[incoming] a copy of the file stays', error)
    })
  }
  // During a save, the question still belongs to another file. The line at the top offers
  // this one after the save.
  if (!waitingFiles.value.length || savingFile.value) return
  // The question opens a new page, and an open window would lose its words.
  if (openParts().length) {
    alert(
      'A file waits for its booking. Close the open window first, then tap "Choose the booking".',
    )
    return
  }
  // A changed form on a page asks first. If the person stays, the line at the top still
  // offers the file.
  await router.push({ name: 'open-file' })
}

/** Opens the question "Which booking gets this file?" for each file that arrives. */
export async function receiveFiles(router: Router): Promise<void> {
  await incomingFiles.addListener('file', (incoming) => {
    take(router, incoming).catch((error: unknown) => {
      logger.error('[incoming] the question did not open', error)
    })
  })
}
