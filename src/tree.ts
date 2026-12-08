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

/** Post-order traversal avoids recursion limits and rejects malformed topology. */
function visitPostOrder<T extends TreeNode>(nodes:readonly T[],childrenFor:TreeChildren<T>,visit:(node:T,children:readonly T[])=>void){
  type Frame={node:T;children?:readonly T[]}
  const stack:Frame[]=[],seen=new Set<string>()
  for(let i=nodes.length-1;i>=0;i--)stack.push({node:nodes[i]!})
  while(stack.length){
    const frame=stack.pop()!
    if(frame.children!==undefined){visit(frame.node,frame.children);continue}
    const node=frame.node
    if(seen.has(node.id))throw new TypeError('Duplicate or cyclic tree node ID: '+node.id)
    seen.add(node.id)
    const children=childrenFor(node)??[]
    stack.push({node,children})
    for(let i=children.length-1;i>=0;i--)stack.push({node:children[i]!})
  }
}
export function filterTree<T extends TreeNode>(nodes: readonly T[], query: string, childrenFor: TreeChildren<T>) {
  const matches = new Set<string>()
  visitPostOrder(nodes,childrenFor,(node,children)=>{
    if(`${node.label} ${node.description??''}`.toLocaleLowerCase().includes(query)||children.some(child=>matches.has(child.id)))matches.add(node.id)
  })
  return matches
}

export function visibleTreeRows<T extends TreeNode>(nodes: readonly T[], childrenFor: TreeChildren<T>, opened: ReadonlySet<string>, matches: ReadonlySet<string> | null) {
  const rows:TreeRow<T>[]=[],seen=new Set<string>()
  type Frame={node:T;parent:string|null;level:number;position:number;siblingCount:number}
  const stack:Frame[]=[]
  function append(siblings:readonly T[],parent:string|null,level:number){
    const visible=matches?siblings.filter(node=>matches.has(node.id)):siblings
    for(let i=visible.length-1;i>=0;i--)stack.push({node:visible[i]!,parent,level,position:i+1,siblingCount:visible.length})
  }
  append(nodes,null,1)
  while(stack.length){
    const frame=stack.pop()!,node=frame.node
    if(seen.has(node.id))throw new TypeError('Duplicate or cyclic visible tree node ID: '+node.id)
    seen.add(node.id)
    const children=childrenFor(node),branch=children?children.length>0:Boolean(node.hasChildren)
    const expanded=branch&&(matches?Boolean(children?.some(child=>matches.has(child.id))):opened.has(node.id))
    rows.push({...frame,branch,expanded})
    if(expanded&&children)append(children,node.id,frame.level+1)
  }
  return rows
}

export function selectableLeaves<T extends TreeNode>(nodes: readonly T[], childrenFor: TreeChildren<T>) {
  const leaves=new Map<string,readonly string[]>()
  visitPostOrder(nodes,childrenFor,(node,children)=>{
    if(node.disabled){leaves.set(node.id,[]);return}
    if(!children.length){leaves.set(node.id,[node.id]);return}
    // Reuse a single child's immutable-by-contract leaf list, avoiding a copy
    // for every ancestor in a long chain.
    if(children.length===1){leaves.set(node.id,leaves.get(children[0]!.id)!);return}
    const descendants:string[]=[]
    for(const child of children)for(const id of leaves.get(child.id)!)descendants.push(id)
    leaves.set(node.id,descendants)
  })
  return leaves
}

export type TreeCheckState = 'true' | 'false' | 'mixed'

/** Linear-space index. Materialize descendants only when a subtree is toggled. */
export function createTreeCheckIndex<T extends TreeNode>(nodes:readonly T[],childrenFor:TreeChildren<T>){
  type Group={readonly children:readonly string[];readonly total:number}
  const groups=new Map<string,Group>()
  visitPostOrder(nodes,childrenFor,(node,children)=>{
    if(node.disabled){groups.set(node.id,{children:[],total:0});return}
    const keys=children.map(child=>child.id)
    const total=keys.length?keys.reduce((sum,key)=>sum+groups.get(key)!.total,0):1
    groups.set(node.id,{children:keys,total})
  })
  function getLeaves(id:string):string[]{
    const result:string[]=[],stack=[id]
    while(stack.length){
      const key=stack.pop()!,group=groups.get(key)
      if(!group?.total)continue
      if(!group.children.length){result.push(key);continue}
      for(let i=group.children.length-1;i>=0;i--)stack.push(group.children[i]!)
    }
    return result
  }
  function getStates(checked:ReadonlySet<string>):ReadonlyMap<string,TreeCheckState>{
    const counts=new Map<string,number>(),states=new Map<string,TreeCheckState>()
    // Post-order insertion ensures child counts are available before parents.
    for(const [key,group] of groups){
      const count=!group.total?0:group.children.length
        ?group.children.reduce((sum,child)=>sum+counts.get(child)!,0)
        :Number(checked.has(key))
      counts.set(key,count)
      states.set(key,count===0?'false':count===group.total?'true':'mixed')
    }
    return states
  }
  return {getLeaves,getStates}
}
