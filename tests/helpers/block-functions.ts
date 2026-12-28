import { parseAst } from 'vite'

interface Node {
  readonly type: string
  readonly id?: { readonly name: string } | null
}

const isNode = (value: unknown): value is Node =>
  typeof (value as Node | null)?.type === 'string'

/**
 * The functions of a classic script that stand in a block outside of any function. In
 * Safari 16.4, such a function does not see a constant of its block. A module and the
 * inside of a function do not have this fault.
 */
export function blockFunctions(code: string): readonly string[] {
  const search = (node: Node, isTop: boolean): readonly string[] => {
    if (node.type === 'FunctionDeclaration')
      return isTop ? [] : [node.id?.name ?? 'a function without a name']
    // A class or a function has a scope of its own.
    if (/Function|^Class/.test(node.type)) return []
    return Object.values(node)
      .flat()
      .filter(isNode)
      .flatMap((child) => search(child, node.type === 'Program'))
  }
  return search(parseAst(code) as unknown as Node, true)
}
