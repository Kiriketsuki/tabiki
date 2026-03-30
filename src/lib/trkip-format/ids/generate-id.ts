// src/lib/trkip-format/ids/generate-id.ts
import { customAlphabet } from 'nanoid'

const NANOID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

const nanoid = customAlphabet(NANOID_ALPHABET, 4)

export function generateNanoid(length = 12): string {
  return customAlphabet(NANOID_ALPHABET, length)()
}

/**
 * Convert a string to a URL-safe ASCII slug.
 *
 * Only ASCII lowercase alphanumerics, spaces (converted to hyphens), and
 * hyphens survive. All other characters — including accented Latin (e.g. "ö"),
 * CJK (e.g. "東京"), and other non-ASCII scripts — are stripped. Pure
 * non-ASCII input produces an empty string; callers should provide a fallback.
 */
export function slugify(input: string, maxLength?: number): string {
  let slug = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')

  if (maxLength !== undefined && slug.length > maxLength) {
    slug = slug.slice(0, maxLength)
    // Truncate at last hyphen to avoid cutting mid-word
    const lastHyphen = slug.lastIndexOf('-')
    if (lastHyphen > 0) {
      slug = slug.slice(0, lastHyphen)
    }
    slug = slug.replace(/-+$/, '')
  }

  return slug
}

/**
 * Generate a trip slug from a human-readable name.
 *
 * Delegates to {@link slugify} with a 50-char cap. Non-ASCII names (e.g.
 * "東京", "Hội An") produce an empty slug and fall back to `"trip"`.
 */
export function generateTripSlug(name: string): string {
  return slugify(name, 50) || 'trip'
}

/**
 * Generate a format-conformant item ID from a human-readable name.
 *
 * Produces `{slug}-{nanoid(4)}` where the slug is ASCII-only (see
 * {@link slugify}). Non-ASCII names fall back to `"item"`. The 4-char suffix
 * uses `nanoid` (CSPRNG-backed) for collision avoidance — callers needing
 * deterministic IDs should use {@link slugify} with their own suffix.
 */
export function generateItemId(name: string): string {
  const slug = slugify(name, 36) || 'item'
  return `${slug}-${nanoid()}`
}
