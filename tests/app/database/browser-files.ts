/** Runs the rules of the ticket files on the store of a real browser. */
import { browserFiles } from '@/domains/booking/services/attachment-store'
import { FILE_RULES, prepareFiles } from './file-rules'

async function checkAll(): Promise<string[]> {
  const kept: string[] = []
  for (const { name, check } of FILE_RULES) {
    await prepareFiles(browserFiles)
    await check(browserFiles)
    kept.push(name)
  }
  return kept
}

export const kept = checkAll()
