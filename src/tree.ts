export interface TreeNode {
  id: string
  label: string
  description?: string | undefined
  disabled?: boolean | undefined
  hasChildren?: boolean | undefined
  children?: readonly TreeNode[] | undefined
}
export interface TreeRow<T extends TreeNode = TreeNode> {
  node: T
  parent: string | null
  level: number
  position: number
  siblingCount: number
  branch: boolean
  expanded: boolean
}

export type TreeChildren<T extends TreeNode = TreeNode> = (node: T) => readonly T[] | undefined

export function filterTree<T extends TreeNode>(nodes: readonly T[], query: string, childrenFor: TreeChildren<T>) {
  const matches = new Set<string>()
  function visit(node: T): boolean {
    const children = childrenFor(node)
    const labelMatches = `${node.label} ${node.description ?? ''}`.toLocaleLowerCase().includes(query)
    let childMatches = false
    for (const child of children ?? []) {
      if (visit(child)) childMatches = true
    }
    if (labelMatches || childMatches) matches.add(node.id)
    return matches.has(node.id)
  }
  nodes.forEach(visit)
  return matches
}

export function visibleTreeRows<T extends TreeNode>(nodes: readonly T[], childrenFor: TreeChildren<T>, opened: ReadonlySet<string>, matches: ReadonlySet<string> | null) {
  const rows: TreeRow<T>[] = []
  function visit(siblings: readonly T[], parent: string | null, level: number) {
    const visible = matches ? siblings.filter(node => matches.has(node.id)) : siblings
    visible.forEach((node, index) => {
      const children = childrenFor(node)
      const branch = children ? children.length > 0 : Boolean(node.hasChildren)
      const expanded = branch && (matches ? Boolean(children?.some(child => matches.has(child.id))) : opened.has(node.id))
      rows.push({ node, parent, level, position: index + 1, siblingCount: visible.length, branch, expanded })
      if (expanded && children) visit(children, node.id, level + 1)
    })
  }
  visit(nodes, null, 1)
  return rows
}

export function selectableLeaves<T extends TreeNode>(nodes: readonly T[], childrenFor: TreeChildren<T>) {
  const leaves = new Map<string, readonly string[]>()
  function visit(node: T): readonly string[] {
    const children = childrenFor(node)
    const descendants = children?.flatMap(visit) ?? []
    const own = node.disabled ? [] : children?.length ? descendants : [node.id]
    leaves.set(node.id, own)
    return own
  }
  nodes.forEach(visit)
  return leaves
}
