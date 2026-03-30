import { describe, it, expect } from 'vitest'
import { sanitizeForObsidian } from '@/lib/trkip-format/obsidian/compliance'

function makeFile(frontmatter: string, body = ''): string {
  return `---\n${frontmatter}\n---\n${body}`
}

describe('sanitizeForObsidian()', () => {
  // ---------------------------------------------------------------------------
  // valid-yaml
  // ---------------------------------------------------------------------------

  describe('rule: valid-yaml', () => {
    it('clean: well-formed frontmatter → 0 valid-yaml warnings', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Japan 2026\nstatus: planning')],
      ])
      const result = sanitizeForObsidian(files)
      expect(
        result.warnings.filter((w) => w.rule === 'valid-yaml'),
      ).toHaveLength(0)
    })

    it('dirty: malformed YAML → valid-yaml warning emitted, file still returned', () => {
      const files = new Map([['trip.trkip.md', makeFile('name: [unclosed')]])
      const result = sanitizeForObsidian(files)
      expect(result.warnings.some((w) => w.rule === 'valid-yaml')).toBe(true)
      expect(result.files.has('trip.trkip.md')).toBe(true)
    })
  })

  // ---------------------------------------------------------------------------
  // quoted-special-chars
  // ---------------------------------------------------------------------------

  describe('rule: quoted-special-chars', () => {
    it('clean: values with no special chars → 0 quoted-special-chars warnings', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Tokyo Adventures\nstatus: planning')],
      ])
      const result = sanitizeForObsidian(files)
      expect(
        result.warnings.filter((w) => w.rule === 'quoted-special-chars'),
      ).toHaveLength(0)
    })

    it('dirty: string value containing # → quoted-special-chars warning emitted for that field', () => {
      // YAML parses the quoted value to string `Japan #1 Trip`; # triggers the quoted-special-chars rule
      const files = new Map([
        ['trip.trkip.md', makeFile('name: "Japan #1 Trip"\nstatus: planning')],
      ])
      const result = sanitizeForObsidian(files)
      const warns = result.warnings.filter(
        (w) => w.rule === 'quoted-special-chars',
      )
      expect(warns.length).toBeGreaterThanOrEqual(1)
      expect(warns[0].field).toBe('name')
    })
  })

  // ---------------------------------------------------------------------------
  // date-as-string
  // ---------------------------------------------------------------------------

  describe('rule: date-as-string', () => {
    it('clean: frontmatter with no date-like values → 0 date-as-string warnings', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Japan 2026\nstatus: planning')],
      ])
      const result = sanitizeForObsidian(files)
      expect(
        result.warnings.filter((w) => w.rule === 'date-as-string'),
      ).toHaveLength(0)
    })

    it('dirty: bare YYYY-MM-DD value → date-as-string warning emitted with quoted sanitized value', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Japan\nstart_date: 2026-04-10')],
      ])
      const result = sanitizeForObsidian(files)
      const warns = result.warnings.filter((w) => w.rule === 'date-as-string')
      expect(warns.length).toBeGreaterThanOrEqual(1)
      expect(warns[0].field).toBe('start_date')
      expect(warns[0].sanitized).toBe("'2026-04-10'")
      // Verify the output file contains a quoted date (not bare)
      const content = result.files.get('trip.trkip.md') ?? ''
      expect(content).toMatch(/start_date: ['"]2026-04-10['"]/)
    })
  })

  // ---------------------------------------------------------------------------
  // empty-array
  // ---------------------------------------------------------------------------

  describe('rule: empty-array', () => {
    it('clean: tags as explicit empty array → 0 empty-array warnings', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Japan\ntags: []')],
      ])
      const result = sanitizeForObsidian(files)
      expect(
        result.warnings.filter((w) => w.rule === 'empty-array'),
      ).toHaveLength(0)
    })

    it('dirty: null array-typed field (bare key with no value) → empty-array warning emitted, sanitized to []', () => {
      const files = new Map([['trip.trkip.md', makeFile('name: Japan\ntags:')]])
      const result = sanitizeForObsidian(files)
      const warns = result.warnings.filter((w) => w.rule === 'empty-array')
      expect(warns.length).toBeGreaterThanOrEqual(1)
      expect(warns[0].field).toBe('tags')
      expect(warns[0].sanitized).toBe('[]')
    })

    it('dirty: null scalar field → empty-array warning emitted but field omitted (not coerced to [])', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Japan\nstatus:\nbudget:')],
      ])
      const result = sanitizeForObsidian(files)
      const warns = result.warnings.filter((w) => w.rule === 'empty-array')
      const statusWarns = warns.filter((w) => w.field === 'status')
      const budgetWarns = warns.filter((w) => w.field === 'budget')
      expect(statusWarns).toHaveLength(1)
      expect(statusWarns[0].sanitized).toBe('<omitted>')
      expect(budgetWarns).toHaveLength(1)
      expect(budgetWarns[0].sanitized).toBe('<omitted>')
      // Verify the serialized output does not contain status: [] or budget: []
      const content = result.files.get('trip.trkip.md') ?? ''
      expect(content).not.toContain('status: []')
      expect(content).not.toContain('budget: []')
    })

    it('dirty: null array-typed field coerces to [], null scalar field is omitted', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Japan\ntags:\nstatus:')],
      ])
      const result = sanitizeForObsidian(files)
      const content = result.files.get('trip.trkip.md') ?? ''
      expect(content).toContain('tags: []\n')
      expect(content).not.toContain('status: []')
      expect(content).not.toContain('status:')
    })
  })

  // ---------------------------------------------------------------------------
  // safe-filename
  // ---------------------------------------------------------------------------

  describe('rule: safe-filename', () => {
    it('clean: normal filename → 0 safe-filename warnings', () => {
      const files = new Map([['trip.trkip.md', makeFile('name: Japan')]])
      const result = sanitizeForObsidian(files)
      expect(
        result.warnings.filter((w) => w.rule === 'safe-filename'),
      ).toHaveLength(0)
    })

    it('dirty: filename with colon → replaced with dash, safe-filename warning emitted', () => {
      const files = new Map([['trip:japan.trkip.md', makeFile('name: Japan')]])
      const result = sanitizeForObsidian(files)
      const warns = result.warnings.filter((w) => w.rule === 'safe-filename')
      expect(warns.length).toBeGreaterThanOrEqual(1)
      expect(warns[0].sanitized).toBe('trip-japan.trkip.md')
      expect(result.files.has('trip-japan.trkip.md')).toBe(true)
    })
  })

  // ---------------------------------------------------------------------------
  // no-raw-html
  // ---------------------------------------------------------------------------

  describe('rule: no-raw-html', () => {
    it('clean: no HTML tags in body → 0 no-raw-html warnings', () => {
      const files = new Map([
        ['trip.trkip.md', makeFile('name: Japan', 'Clean body text only.')],
      ])
      const result = sanitizeForObsidian(files)
      expect(
        result.warnings.filter((w) => w.rule === 'no-raw-html'),
      ).toHaveLength(0)
    })

    it('dirty: <script> tag in body → stripped, no-raw-html warning emitted', () => {
      const body = "<script>alert('xss')</script>\nNormal content."
      const files = new Map([['trip.trkip.md', makeFile('name: Japan', body)]])
      const result = sanitizeForObsidian(files)
      const warns = result.warnings.filter((w) => w.rule === 'no-raw-html')
      expect(warns.length).toBeGreaterThanOrEqual(1)
      expect(warns[0].field).toBe('body')
      const content = result.files.get('trip.trkip.md') ?? ''
      expect(content).not.toContain('<script>')
      expect(content).toContain('Normal content.')
    })
  })
})
