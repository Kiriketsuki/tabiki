interface Part {
  name: string
  version: string
  licence: string
}

interface Notices {
  parts: (Part & { text: number })[]
  texts: string[]
}

export type Notice = Part & { id: number; terms: string }

async function read(path: string): Promise<Notices> {
  const answer = await fetch(path)
  if (!answer.ok) throw new Error('Missing licence list.')
  return (await answer.json()) as Notices
}

/** Read both files from inside the phone app, even in flight mode. */
export async function phoneLicences(): Promise<Notice[]> {
  const files = await Promise.all([
    read('/web-licences.json'),
    read('/native-licences.json'),
  ])
  const notices: Notice[] = []
  for (const { parts, texts } of files) {
    if (!parts.length) throw new Error('Empty licence list.')
    for (const { name, version, licence, text } of parts) {
      const terms = texts[text]
      if (!name || !version || !licence || !terms?.trim())
        throw new Error('Missing licence.')
      // A Capacitor plugin can have both JavaScript and native code.
      const known = notices.some(
        (part) =>
          part.name === name &&
          part.version === version &&
          part.licence === licence &&
          part.terms === terms,
      )
      if (!known)
        notices.push({ id: notices.length, name, version, licence, terms })
    }
  }
  return notices.sort((a, b) => a.name.localeCompare(b.name))
}
