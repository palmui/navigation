import type { TreeNode } from './tree.js'

export interface TreeLoadContext { readonly signal: AbortSignal }
export type TreeLoadChildren<T extends TreeNode = TreeNode> = (node: T, context: TreeLoadContext) => Promise<readonly T[]>
export type TreeLoadState = 'idle' | 'loading' | 'loaded' | 'error'
export interface TreeLoaderOptions<T extends TreeNode> {
  readonly nodes: readonly T[]
  readonly children: (node: T) => readonly T[] | undefined
  readonly loadChildren?: TreeLoadChildren<T> | undefined
  readonly onChange?: ((node: T, state: TreeLoadState) => void) | undefined
  readonly onError?: ((node: T, error: unknown) => void) | undefined
  readonly onObserverError?: ((error: unknown) => void) | undefined
}
/** Owns loaded children, globally unique node IDs and cancellation. The renderer owns expansion. */
export function createTreeLoader<T extends TreeNode>(options: TreeLoaderOptions<T>) {
  const known = new Map<string, T>()
  const ownedChildren = new Map<T, readonly T[] | undefined>()
  const pending = new Map<string, AbortController>()
  const checking = new Set<string>()
  const failed = new Set<string>()
  let destroyed = false
  const aborted=Symbol('aborted')
  function notify<A extends unknown[]>(callback: ((...args:A)=>void)|undefined,...args:A){
    try{callback?.(...args)}catch(error){try{options.onObserverError?.(error)}catch{/* Observers cannot strand the loader. */}}
  }

  // Validate a complete batch before making any ID visible. Iterative traversal
  // also rejects repeated references and cycles, without recursing into malformed data.
  function validate(nodes: readonly T[], snapshots?: Map<T, readonly T[] | undefined>): Map<string, T> {
    if (!Array.isArray(nodes)) throw new TypeError('Tree children must be an array')
    const batch = new Map<string, T>(), stack = [...nodes].reverse()
    while (stack.length) {
      const node = stack.pop()!
      if (!node || typeof node.id !== 'string' || typeof node.label !== 'string' || known.has(node.id) || batch.has(node.id)) throw new TypeError('Invalid or duplicate tree node ID')
      batch.set(node.id, node)
      const children = options.children(node)
      if (destroyed) break
      if (children !== undefined) {
        if (!Array.isArray(children)) throw new TypeError('Tree children must be an array')
        // A lazy response owns every child list it validates, not just
        // the top-level provider array. Copy before visiting descendants.
        const list = snapshots ? Object.freeze([...children]) : children
        snapshots?.set(node, list)
        for (let i=list.length-1;i>=0;i--) stack.push(list[i]!)
      } else snapshots?.set(node, undefined)
    }
    return batch
  }
  for (const [id,node] of validate(options.nodes)) known.set(id,node)

  function children(node: T): readonly T[] | undefined {
    return ownedChildren.has(node) ? ownedChildren.get(node) : options.children(node)
  }
  function state(node: T): TreeLoadState {
    return pending.has(node.id) ? 'loading' : failed.has(node.id) ? 'error' : children(node) !== undefined ? 'loaded' : 'idle'
  }
  async function load(node: T): Promise<boolean> {
    const id=node.id
    if (destroyed || known.get(id) !== node || node.disabled || !node.hasChildren || pending.has(id) || checking.has(id) || !options.loadChildren) return false
    // Reserve eligibility before calling the consumer resolver, so nested
    // requests for the same node cannot supersede the first request.
    checking.add(id)
    try{if(children(node)!==undefined)return false}finally{checking.delete(id)}
    // The consumer's children resolver can dispose the loader synchronously.
    if (destroyed) return false
    const controller = new AbortController()
    pending.set(node.id,controller);failed.delete(node.id)
    const current = () => !destroyed && !controller.signal.aborted && pending.get(node.id) === controller
    notify(options.onChange,node,'loading')
    if (!current()) return false
    let result: readonly T[], batch: Map<string,T>
    const snapshots = new Map<T, readonly T[] | undefined>()
    try {
      let release=()=>{}
      const cancellation=new Promise<typeof aborted>(resolve=>{
        const cancel=()=>resolve(aborted)
        controller.signal.addEventListener('abort',cancel,{once:true})
        release=()=>controller.signal.removeEventListener('abort',cancel)
        if(controller.signal.aborted)cancel()
      })
      let response:readonly T[]|typeof aborted
      try{response=await Promise.race([options.loadChildren(node,{signal:controller.signal}),cancellation])}finally{release()}
      if(response===aborted||!current())return false
      // Validate and commit exactly the same topology, even if a resolver
      // changes a provider array during traversal.
      if(!Array.isArray(response))throw new TypeError('Tree children must be an array')
      result=Object.freeze([...response])
      batch=validate(result,snapshots)
      if(!current())return false
    } catch (error) {
      if (!current()) return false
      pending.delete(node.id);failed.add(node.id)
      notify(options.onChange,node,'error')
      if (!destroyed) notify(options.onError,node,error)
      return false
    }
    pending.delete(node.id)
    for (const [id,child] of batch) known.set(id,child)
    for (const [child,list] of snapshots) ownedChildren.set(child,list)
    ownedChildren.set(node,result)
    notify(options.onChange,node,'loaded')
    return true
  }
  return {
    children,state,load,
    has: (id:string) => known.has(id),
    get: (id:string) => known.get(id),
    destroy() {
      if (destroyed) return
      destroyed = true
      for (const controller of pending.values()) controller.abort()
      pending.clear();checking.clear();ownedChildren.clear();failed.clear();known.clear()
    },
  }
}
