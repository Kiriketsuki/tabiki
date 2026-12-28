/** Compare the current tree with a base commit. Use --list for the full inventory. */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parse } from 'vue/compiler-sfc'
import postcss from 'postcss'
import colors from 'color-name'
import ts from 'typescript'

const shared = new Set([
  'src/styles/tokens.css',
  'src/styles/paper.css',
  'src/styles/paper-inks.ts',
  'src/styles/tabiki-hand.css',
  'src/styles/map-inks.ts',
])

const length =
  /(?:\d*\.)?\d+(?:px|r?em|[sld]?v[wh]|vmin|vmax|ch|lh|pt|cq[wi])\b/i
const color =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|(?:ok)?(?:lab|lch)|color)\(/i
const utilities = [
  /^(?:[mp][xytrbles]?|gap(?:-[xy])?|space-[xy]|size|(?:min-|max-)?[wh]|inset(?:-[xy])?|left|right|start|end|top|bottom|basis|translate-[xy]|scroll-[mp][xytrbl]?)-(?:\d|px\b|\[)/,
  /^rounded(?:-|$)|^(?:border|outline|ring|divide|stroke)(?:-[xytrbles])?(?:$|-(?:\d|solid|dashed|dotted|double|\[))/,
  /^(?:leading|tracking)-|^text-(?:xs|sm|base|lg|\d*xl|\[)(?:\b|$)/,
  /^(?:bg|text|border|ring|outline|divide|from|via|to|fill|stroke|accent|placeholder|caret|decoration)-(?:white\b|black\b|[a-z]+-\d|\[)/,
]

function literal(prop, value) {
  if (length.test(value) || color.test(value)) return true
  if (
    /^(?:font-size|line-height)$/.test(prop) &&
    /^(?:[.\d]|small|medium|large)/.test(value)
  )
    return true
  if (
    /^(?:border|outline)/.test(prop) &&
    /\b(thin|medium|thick|solid|dotted|dashed|double)\b/.test(value)
  )
    return true
  return (
    /color|background|border|outline|fill|stroke|shadow|^--/.test(prop) &&
    value
      .toLowerCase()
      .split(/\s+/)
      .some((word) => Object.hasOwn(colors, word))
  )
}

export function findings(file, source) {
  if (shared.has(file) || file.startsWith('src/shared/ui/paper/')) return []
  const rows = []
  const add = (line, value) =>
    rows.push({ line, value: value.replace(/\s+/g, ' ').trim() })
  function classes(text, line) {
    for (const { 0: word, index } of text.matchAll(/\S+/g)) {
      const name = word.replace(/^(?:[\w-]+:)+/, '').replace(/^[!-]+/, '')
      if (
        /-\[(?:color:|length:)?var\(--[\w-]+\)\]!?$|-\(--[\w-]+\)!?$/.test(name)
      )
        continue
      if (utilities.some((pattern) => pattern.test(name)))
        add(line + text.slice(0, index).split('\n').length - 1, word)
    }
  }
  function css(text, line) {
    const root = postcss.parse(text, { from: file })
    root.walkDecls((d) => {
      if (literal(d.prop, d.value))
        add(line + d.source.start.line - 1, d.prop + ': ' + d.value)
    })
    root.walkAtRules((rule) => {
      const at = line + rule.source.start.line - 1
      if (rule.name === 'apply') classes(rule.params, at)
      else if (length.test(rule.params))
        add(at, '@' + rule.name + ' ' + rule.params)
    })
  }
  function code(text, line, binding = '') {
    const style = binding === 'style'
    const tree = ts.createSourceFile('part.ts', text, ts.ScriptTarget.Latest)
    function visit(node, parent) {
      const prop =
        parent && ts.isPropertyAssignment(parent) && node === parent.initializer
          ? parent.name
              .getText(tree)
              .replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
              .replace(/['"]/g, '')
          : ''
      if (
        ts.isStringLiteralLike(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddleOrTemplateTail(node)
      ) {
        const at =
          line + tree.getLineAndCharacterOfPosition(node.getStart(tree)).line
        // A map layer can have the name "border". A class binding gives it a different meaning.
        const bare = /^(?:border|ring|stroke|outline|divide|rounded)$/.test(
          node.text,
        )
        const className =
          binding === 'class' ||
          prop === 'class' ||
          (parent &&
            ts.isVariableDeclaration(parent) &&
            /class/i.test(parent.name.getText(tree)))
        if (!style && (!bare || className)) classes(node.text, at)
        if (
          (style || !node.text.includes('[')) &&
          literal(prop || (style ? 'color' : ''), node.text)
        )
          add(at, prop ? prop + ': ' + node.text : node.text)
      } else if (
        ts.isNumericLiteral(node) &&
        /^(font-size|line-height)$/.test(prop)
      ) {
        add(
          line + tree.getLineAndCharacterOfPosition(node.getStart(tree)).line,
          prop + ': ' + node.text,
        )
      }
      ts.forEachChild(node, (child) => visit(child, node))
    }
    visit(tree)
  }
  function template(node) {
    for (const attr of node.props ?? []) {
      const key = attr.arg?.content ?? attr.name
      const line = attr.loc.start.line
      if (attr.exp && (key === 'style' || key === 'class'))
        code('(' + attr.exp.content + ')', line, key)
      else if (attr.value) {
        const value = attr.value.content
        if (key === 'style') css(value, line)
        else if (key === 'class') classes(value, line)
        else if (
          /^(fill|stroke|font-size|width|height)$/.test(key) &&
          literal(key, value)
        )
          add(line, key + ': ' + value)
      }
    }
    for (const child of node.children ?? []) template(child)
  }
  if (file.endsWith('.vue')) {
    const { descriptor, errors } = parse(source, { filename: file })
    if (errors.length) throw new Error(file + ' ' + String(errors[0]))
    for (const s of descriptor.styles) css(s.content, s.loc.start.line)
    for (const s of [descriptor.script, descriptor.scriptSetup])
      if (s) code(s.content, s.loc.start.line)
    if (descriptor.template?.ast) template(descriptor.template.ast)
  } else if (file.endsWith('.css')) css(source, 1)
  else code(source, 1)
  return rows
}

// A deletion cannot pay for a new value. Count duplicates separately in each file.
export function additions(before, after) {
  const left = new Map()
  for (const { value } of before) left.set(value, (left.get(value) ?? 0) + 1)
  return after.filter(({ value }) => {
    if (!left.get(value)) return true
    left.set(value, left.get(value) - 1)
    return false
  })
}

function git(...args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  })
}
function check(base = 'HEAD') {
  const list = base === '--list'
  const paths = (...args) => git(...args, '-z', '--', 'src').split('\0')
  const old = new Set(list ? [] : paths('ls-tree', '-r', '--name-only', base))
  const changed = list
    ? old
    : paths('diff', '--name-only', '--no-renames', base)
  const files = new Set([
    ...changed,
    ...paths(
      'ls-files',
      '--others',
      '--exclude-standard',
      ...(list ? ['--cached'] : []),
    ),
  ])
  let count = 0
  for (const file of files) {
    if (!/\.(vue|css|[jt]sx?)$/.test(file) || !existsSync(file)) continue
    if (/\/__tests__\/|\.(?:spec|test|d)\.ts$/.test(file)) continue
    const before = old.has(file)
      ? findings(file, git('show', base + ':' + file))
      : []
    const after = findings(file, readFileSync(file, 'utf8'))
    for (const { line, value } of additions(before, after)) {
      console.log(file + ':' + line + ' ' + value)
      count++
    }
  }
  if (!list && count) {
    console.error(
      'Use a paper part or a shared value for each new style above.',
    )
    process.exitCode = 1
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  check(process.argv[2])
