// @vitest-environment node
import { globSync, readFileSync } from 'node:fs'
import { compileScript, parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

// The built app compiles the template into the script. If a function comes from another
// part, as in "const { stop } = useLink()", Vue then takes it for the ref "stop" and calls
// it when the element appears. In a draft of #478, a visit to the share screen would have
// stopped the link of the group that way (#493). The other unit tests compile the template
// apart, so they cannot see it. A plain function does no harm today, but it can move to
// another part.

interface TemplateNode {
  readonly props?: readonly {
    readonly name: string
    readonly value?: { readonly content?: string }
  }[]
  readonly children?: readonly unknown[]
}

/** The names of the refs in a template. A bound ref is a function on purpose. */
function refNames(node: TemplateNode): string[] {
  const own = (node.props ?? []).flatMap(({ name, value }) =>
    name === 'ref' && value?.content ? [value.content] : [],
  )
  return [
    ...own,
    ...(node.children ?? []).flatMap((child) =>
      refNames(child as TemplateNode),
    ),
  ]
}

/** Returns the template refs whose name belongs to something that is no ref. */
function wrongRefs(source: string, filename: string): string[] {
  const { descriptor } = parse(source, { filename })
  const { scriptSetup, template } = descriptor
  if (!scriptSetup || !template?.ast) return []
  const { bindings = {} } = compileScript(descriptor, { id: filename })
  const isRef = (name: string): boolean =>
    new RegExp(
      `\\b(?:const|let) ${name}\\b[^=]*=\\s*(?:ref|shallowRef|useTemplateRef)\\b`,
    ).test(scriptSetup.content)
  return [...new Set(refNames(template.ast as TemplateNode))].filter(
    (name) => name in bindings && !isRef(name),
  )
}

const page = (script: string): string =>
  `<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
${script}
</script>
<template><button ref="stop" /></template>`

describe('The name of a template ref', () => {
  it.each([
    ['a function', 'function stop() {}'],
    ['a function from another part', 'const { stop } = useLink()'],
    ['a constant', "const stop = 'text'"],
  ])('is refused when it is %s', (_name, script) => {
    expect(wrongRefs(page(script), 'page.vue')).toEqual(['stop'])
  })

  it.each([
    ['a ref', 'const stop = ref<HTMLElement>()'],
    ['a template ref', "const stop = useTemplateRef<HTMLElement>('stop')"],
    ['no other binding', "const button = useTemplateRef<HTMLElement>('stop')"],
  ])('is fine when it is %s', (_name, script) => {
    expect(wrongRefs(page(script), 'page.vue')).toEqual([])
  })

  it('belongs to a ref in each page and each part of the app', () => {
    const files = globSync('src/**/*.vue')
    expect(files.length).toBeGreaterThan(100)
    expect(
      files.flatMap((file) =>
        wrongRefs(readFileSync(file, 'utf8'), file).map(
          (name) => `${file}: ref="${name}" needs another name`,
        ),
      ),
    ).toEqual([])
  }, 60_000)
})
