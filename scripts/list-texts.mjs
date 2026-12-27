/**
 * Lists every text of the app that a person can see or hear.
 *
 *   node scripts/list-texts.mjs          prints a table: kind, place, text
 *   node scripts/list-texts.mjs --json   prints the same list as JSON
 *   node scripts/list-texts.mjs --unused prints the files that no page loads
 *
 * The script reads the source, so the list never misses a new screen. It keeps a
 * text in doubt, because a technical text in the list is easy to skip and a
 * missing text is not.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { parse as parseSfc } from '@vue/compiler-sfc'
import ts from 'typescript'

const SOURCE_DIR = 'src'
const START_FILE = join(SOURCE_DIR, 'main.ts')
const IMPORT = /(?:from|import|import\(|new URL\()\s*['"]([@.][^'"]*)['"]/g
const TEXT_NODE = 2
const INTERPOLATION_NODE = 5
const ATTRIBUTE = 6
const DIRECTIVE = 7

/** Attributes and props that hold words for a person. */
const TEXT_PROPS =
  /^(aria-?label|aria-?description|aria-?valuetext|aria-?roledescription|placeholder|title|alt|label|message|hint|text|description|heading|subtitle|empty-?title|empty-?description)$/i
const TEXT_KEYS =
  /(label|title|message|text|hint|copy|description|reason|heading|error|warning|status|summary|placeholder)$/i
const LOG_CALL = /^(console|logger|log)\b/
const NOT_FOR_PEOPLE = [
  /^[a-z0-9_.:/#@[\]()%*-]+$/,
  /^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|PRAGMA|BEGIN|COMMIT|WITH)\b/,
  /^(https?:|data:|blob:|\.{0,2}\/)/,
  /^(bg|text|border)-[a-z]|rgba\(|^\(prefers-|\bSELECT\b/,
  /var\(--|oklch\(|cubic-bezier|\bpx\b|^\d+(\.\d+)?(px|rem|em|%|ms|s)?$/,
]

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory())
      return entry.name === '__tests__' ? [] : sourceFiles(path)
    return /\.(vue|ts)$/.test(entry.name) &&
      !/\.(spec|test|d)\.ts$/.test(entry.name)
      ? [path]
      : []
  })
}

function resolveImport(fromFile, target) {
  const path = target.startsWith('@/')
    ? join(SOURCE_DIR, target.slice(2))
    : join(dirname(fromFile), target)
  return [path, `${path}.ts`, `${path}.vue`, join(path, 'index.ts')].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  )
}

/** Follows the imports from the start of the app, so dead code stays out. */
function loadedFiles() {
  const loaded = new Set([START_FILE])
  for (const file of loaded) {
    if (!/\.(vue|ts)$/.test(file)) continue
    for (const [, target] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const path = resolveImport(file, target)
      if (path) loaded.add(path)
    }
  }
  return loaded
}

const clean = (text) => text.replace(/\s+/g, ' ').trim()
const hasWord = (text) => /\p{L}{2,}/u.test(text.replace(/\{[^}]*\}/g, ''))

/** A template literal reads as text with its expressions in braces. */
function literalText(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text
  if (!ts.isTemplateExpression(node)) return null
  return node.templateSpans.reduce(
    (text, span) =>
      `${text}{${clean(span.expression.getText())}}${span.literal.text}`,
    node.head.text,
  )
}

function parseCode(code) {
  return ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true)
}

function isCompared(node) {
  const { parent } = node
  return (
    (ts.isBinaryExpression(parent) &&
      /^[!=]==?$/.test(parent.operatorToken.getText())) ||
    ts.isCaseClause(parent) ||
    ts.isElementAccessExpression(parent) ||
    ts.isLiteralTypeNode(parent) ||
    ts.isImportDeclaration(parent) ||
    ts.isExportDeclaration(parent) ||
    (ts.isPropertyAssignment(parent) && parent.name === node)
  )
}

function nearestName(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isPropertyAssignment(current)) return current.name.getText()
    if (ts.isVariableDeclaration(current)) return current.name.getText()
    if (
      ts.isBinaryExpression(current) &&
      current.operatorToken.kind === ts.SyntaxKind.EqualsToken
    )
      return current.left.getText()
    if (ts.isFunctionDeclaration(current) || ts.isBlock(current)) return ''
  }
  return ''
}

function enclosingCall(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isNewExpression(current) || ts.isCallExpression(current))
      return current
    if (ts.isStatement(current)) return null
  }
  return null
}

function codeKind(node, text) {
  if (isCompared(node)) return null
  const call = enclosingCall(node)
  const callee = call?.expression.getText() ?? ''
  if (LOG_CALL.test(callee) || callee === 'Symbol') return null
  if (NOT_FOR_PEOPLE.some((pattern) => pattern.test(text))) return null
  if (/Error$/.test(callee)) return 'error'

  const isSentence = /\p{L}.*\s.*\p{L}/u.test(text)
  const isNamedText = TEXT_KEYS.test(nearestName(node).replace(/\.value$/, ''))
  if (isNamedText) return 'code'
  const isCapitalWord = /^\p{Lu}\p{Ll}+$/u.test(text)
  return isSentence || isCapitalWord ? 'code' : null
}

function textsOfCode(code, firstLine, { all = false } = {}) {
  const file = parseCode(code)
  const texts = []
  const visit = (node) => {
    const text = literalText(node)
    if (text !== null && hasWord(text)) {
      const kind = all
        ? isCompared(node)
          ? null
          : 'expression'
        : codeKind(node, clean(text))
      const line = file.getLineAndCharacterOfPosition(node.getStart()).line
      if (kind) texts.push({ kind, line: firstLine + line, text: clean(text) })
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return texts
}

function textsOfTemplate(node) {
  const line = node.loc?.start.line
  if (node.type === TEXT_NODE)
    return hasWord(node.content)
      ? [{ kind: 'screen', line, text: clean(node.content) }]
      : []
  if (node.type === INTERPOLATION_NODE)
    return textsOfCode(node.content.content, line, { all: true })

  const fromProps = (node.props ?? []).flatMap((prop) => {
    if (prop.type === ATTRIBUTE && TEXT_PROPS.test(prop.name))
      return prop.value && hasWord(prop.value.content)
        ? [
            {
              kind: prop.name,
              line: prop.loc.start.line,
              text: clean(prop.value.content),
            },
          ]
        : []
    const isBoundText =
      prop.type === DIRECTIVE &&
      prop.name === 'bind' &&
      TEXT_PROPS.test(prop.arg?.content ?? '')
    if (!isBoundText || !prop.exp) return []
    return textsOfCode(prop.exp.content, prop.loc.start.line, {
      all: true,
    }).map((found) => ({ ...found, kind: prop.arg.content }))
  })
  return [...fromProps, ...(node.children ?? []).flatMap(textsOfTemplate)]
}

function textsOfFile(path) {
  const source = readFileSync(path, 'utf8')
  if (!path.endsWith('.vue')) return textsOfCode(source, 1)

  const { descriptor } = parseSfc(source, { filename: path })
  const template = descriptor.template?.ast
  const scripts = [descriptor.script, descriptor.scriptSetup].filter(Boolean)
  return [
    ...(template ? textsOfTemplate(template) : []),
    ...scripts.flatMap(({ content, loc }) =>
      textsOfCode(content, loc.start.line),
    ),
  ]
}

const loaded = loadedFiles()
const allFiles = sourceFiles(SOURCE_DIR).sort()
const texts = allFiles
  .filter((path) => loaded.has(path))
  .flatMap((path) =>
    textsOfFile(path).map((found) => ({
      ...found,
      file: relative(SOURCE_DIR, path).replaceAll('\\', '/'),
    })),
  )

if (process.argv.includes('--unused')) {
  console.log(allFiles.filter((path) => !loaded.has(path)).join('\n'))
} else if (process.argv.includes('--json')) {
  console.log(JSON.stringify(texts, null, 2))
} else {
  for (const { kind, file, line, text } of texts)
    console.log([kind, `${file}:${line}`, text].join('\t'))
}
