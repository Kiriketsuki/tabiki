import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

function sections(secret: string) {
  return [secret.slice(0, 16), secret.slice(13, 29), secret.slice(-16)]
}

/** Android can shorten a class only when it starts with the package and a dot. */
export function hasLinkActivity(text: string, app: string): boolean {
  const activity = 'app.tabiki.shell.LinkActivity'
  const names = text.split(/[^\w.$/]+/)
  return (
    names.includes(app + '/' + activity) ||
    (activity.startsWith(app + '.') &&
      names.includes(app + '/' + activity.slice(app.length)))
  )
}

/** The crash buffer must contain the Java exception we asked this process to raise. */
export function isAndroidCrash(
  report: string,
  app: string,
  pid: number,
): boolean {
  return (
    report.includes('FATAL EXCEPTION') &&
    report.split(/\r?\n/).includes('Process: ' + app + ', PID: ' + pid) &&
    report.includes('shell-induced crash')
  )
}

/** Keep only a short overlap and counts. No line goes into an artifact or a failure. */
export class Audit {
  readonly #needles: Buffer[]
  readonly #hits = new Set<string>()

  constructor(...secrets: string[]) {
    this.#needles = secrets.flatMap((secret) => {
      return sections(secret).flatMap((part) => {
        const wide = Buffer.from(part, 'utf16le')
        return [Buffer.from(part), wide, Buffer.from(wide).swap16()]
      })
    })
  }

  inspect(label: string, data: Buffer | string): void {
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data)
    if (this.#needles.some((part) => bytes.includes(part)))
      this.#hits.add(label)
  }

  /** Read all processes at all levels, also while a short log buffer turns over. */
  watch(
    label: string,
    command: string,
    args: string[],
    count?: (line: string) => void,
  ) {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let length = 0
    for (const pipe of [child.stdout, child.stderr]) {
      let tail: Buffer = Buffer.alloc(0)
      pipe.on('data', (chunk: Buffer) => {
        if (pipe === child.stdout) length += chunk.length
        const data = Buffer.concat([tail, chunk])
        this.inspect(label, data)
        tail = data.subarray(-64)
      })
    }
    // Classification is in addition to the byte check on both streams.
    if (count)
      for (const input of [child.stdout, child.stderr])
        createInterface({ input }).on('line', count)
    const done = once(child, 'close')
    return async (stop = false) => {
      const running = child.exitCode === null && child.signalCode === null
      if (stop && running) child.kill()
      await done
      if (!length || (stop ? !running : child.exitCode !== 0))
        throw new Error('Incomplete ' + label)
      console.log('Checked ' + length + ' bytes of ' + label + '.')
    }
  }

  finish(): void {
    if (this.#hits.size)
      throw new Error('Private text in ' + [...this.#hits].join(', '))
    console.log('No match for the start, middle or end of either test secret.')
  }
}
