import { activeElementInTree, canRestoreFocus } from '@palmui/core'
import { filterTree, createTreeCheckIndex, visibleTreeRows, type TreeCheckState, type TreeNode, type TreeRow } from './tree.js'
import { createTreeLoader, type TreeLoadChildren } from './tree-loader.js'
import { treeOffsets, treeIndexAt, treeWindowIndices, treeRowInViewport, treeElementInViewport } from './tree-window.js'
import { createNavigationGlyph } from './glyphs.js'
export type TreeSelectionMode='none'|'single'|'multiple'|'check'
export interface TreeViewOptions{
  readonly nodes:readonly TreeNode[];readonly label?:string;readonly selectionMode?:TreeSelectionMode
  readonly expanded?:readonly string[];readonly selected?:readonly string[];readonly checked?:readonly string[]
  readonly onExpandedChange?:(keys:readonly string[])=>void;readonly onSelectedChange?:(keys:readonly string[])=>void;readonly onCheckedChange?:(keys:readonly string[])=>void
  readonly virtual?: { readonly height:number; readonly estimatedRowHeight?:number; readonly overscan?:number }
  readonly loadChildren?: TreeLoadChildren
  readonly loadingLabel?:string;readonly loadErrorLabel?:string;readonly retryLabel?:string
  /** Optional caller-owned search input and live message, outside the tree role. */
  readonly searchInput?:HTMLInputElement
  readonly statusElement?:HTMLElement
  readonly emptyLabel?:string;readonly noResultsLabel?:string
  readonly onLoadError?:(node:TreeNode,error:unknown)=>void
  readonly onActivate?:(node:TreeNode)=>void
}
/** Native tree renderer; loaded descendants are cached until destroy. */
export interface TreeViewBinding{
  readonly expanded:readonly string[];readonly selected:readonly string[];readonly checked:readonly string[];readonly visibleCount:number
  setExpanded(keys:readonly string[]):void;setSelected(keys:readonly string[]):void;setChecked(keys:readonly string[]):void;setQuery(query:string):void;retry(key:string):void;destroy():void
}
const mountedTrees=new WeakSet<HTMLElement>()
const mountedSearch=new WeakSet<HTMLInputElement>()
const mountedStatus=new WeakSet<HTMLElement>()
export function mountTreeView(root:HTMLElement,options:TreeViewOptions):TreeViewBinding{
  const doc=root.ownerDocument,nodes=options.nodes,mode=options.selectionMode??'single'
  const search=options.searchInput,status=options.statusElement
  if(mountedTrees.has(root)||search&&(search.ownerDocument!==doc||root.contains(search)||mountedSearch.has(search)||search.tagName!=='INPUT')||
    status&&(status.ownerDocument!==doc||root.contains(status)||mountedStatus.has(status)||status.contains(root)||search&&status.contains(search)))throw new TypeError('Expected independent, unbound tree, search and status elements')
  const searchControls=search?.getAttribute('aria-controls'),statusRole=status?.getAttribute('role'),statusHidden=status?.hidden,statusText=status?.textContent
  const rootAttributes=new Map(['role','aria-label','aria-multiselectable'].map(name=>[name,root.getAttribute(name)]))
  const hadListClass=root.classList.contains('palm-ui-tree__list')
  const loader=createTreeLoader<TreeNode>({
    nodes,children:node=>node.children,loadChildren:options.loadChildren,
    onChange(node,state){
      let checkedChanged=false
      if(state==='loaded'){
        const wasChecked=mode==='check'&&checked.has(node.id)
        if(mode==='check')checkIndex=createTreeCheckIndex(nodes,children)
        if(wasChecked&&children(node)?.length){
          checked.delete(node.id)
          for(const id of checkIndex?.getLeaves(node.id)??[])checked.add(id)
          checkedChanged=true
        }
      }
      // Topology changes do not supersede a cascade selection. Explicit
      // checked-state changes and disposal still retire this publication.
      const ticket=checkedChanged?++checkedRevision:checkedRevision
      if(checkedChanged)revision++
      render()
      if(checkedChanged&&!destroyed&&ticket===checkedRevision)options.onCheckedChange?.([...checked])
    },
    onError(node,error){options.onLoadError?.(node,error)},
  })
  const children=loader.children
  let checkIndex=mode==='check'?createTreeCheckIndex(nodes,children):undefined
  let checkStates:ReadonlyMap<string,TreeCheckState>|undefined
  const keys=(list:readonly string[])=>new Set(list.filter(key=>loader.has(key)))
  const selectionKeys=(list:readonly string[])=>{
    if(mode!=='single')return keys(list)
    const key=list.find(key=>loader.has(key))
    return new Set(key===undefined?[]:[key])
  }
  let expanded=keys(options.expanded??[]),selected=selectionKeys(options.selected??[]),checked=keys(options.checked??[])
  let query=search?.value.trim().toLocaleLowerCase()??'',focused:string|undefined,destroyed=false,revision=0,checkedRevision=0,rows:TreeRow[]=[]
  let windowPatching=false,renderPending=false
  let fallbackAttributes:{tabindex:string|null;marker:string|null}|undefined
  const elements=new Map<string,HTMLElement>(),wrappers=new Map<string,HTMLElement>()
  const presentations=new Map<string,readonly unknown[]>()
  const virtual=options.virtual&&Number.isFinite(options.virtual.height)&&options.virtual.height>0?options.virtual:undefined
  const estimate=virtual?.estimatedRowHeight&&Number.isFinite(virtual.estimatedRowHeight)&&virtual.estimatedRowHeight>0?virtual.estimatedRowHeight:56
  const overscan=Math.max(0,Math.min(100,Math.floor(Number.isFinite(virtual?.overscan)?virtual!.overscan!:4)))
  const heights=new Map<string,number>(),measuredPresentations=new Map<string,readonly unknown[]>()
  let indices=new Map<string,number>(),available:TreeRow[]=[],enabledIndices=new Map<string,number>(),firstChildren=new Map<string,TreeRow>(),offsets=[0],frame:number|undefined,observer:ResizeObserver|undefined
  const pendingMeasurements=new Map<Element,ResizeObserverEntry>()
  let viewportWidth:number|undefined
  const view=doc.defaultView
  const originalMaxHeight=root.style.maxBlockSize,originalVirtual=root.hasAttribute('data-virtual')
  if(virtual){root.setAttribute('data-virtual','');root.style.maxBlockSize=virtual.height+'px'}
  let loadScheduled=false
  const window=doc.createElement('div');window.className='palm-ui-tree__window';window.setAttribute('role','presentation');root.append(window)
  root.classList.add('palm-ui-tree__list');root.setAttribute('role','tree');root.setAttribute('aria-label',options.label??'Tree')
  if(mode==='multiple'||mode==='check')root.setAttribute('aria-multiselectable','true');else root.removeAttribute('aria-multiselectable')
  if(search&&root.id)search.setAttribute('aria-controls',root.id)
  if(status)status.setAttribute('role','status')
  function checkedState(node:TreeNode){return checkStates?.get(node.id)??'false'}
  function setEmptyFallback(enabled:boolean){
    if(enabled){
      if(fallbackAttributes)return
      const original={tabindex:root.getAttribute('tabindex'),marker:root.getAttribute('data-tree-focus-fallback')}
      fallbackAttributes=original
      root.setAttribute('data-tree-focus-fallback','')
      if(!destroyed&&fallbackAttributes===original)root.tabIndex=0
    }else if(fallbackAttributes){
      const original=fallbackAttributes
      fallbackAttributes=undefined
      restoreAttribute(root,'data-tree-focus-fallback',original.marker)
      restoreAttribute(root,'tabindex',original.tabindex)
    }
  }
  function searchAvailable(){
    return search?.isConnected&&!search.matches(':disabled')&&search.getClientRects().length>0&&
      !search.closest('[inert]')&&view?.getComputedStyle(search).visibility==='visible'
  }
  function render(){
    if(destroyed)return
    if(windowPatching){renderPending=true;return}
    checkStates=checkIndex?.getStates(checked)
    const active=activeElementInTree(root)
    const hadFocus=window.contains(active)||active===root&&fallbackAttributes!==undefined,retryFocus=(active as HTMLElement|null)?.dataset.treeRetry,parents=new Map(rows.map(row=>[row.node.id,row.parent]))
    const previousRows=rows
    const nextRows=visibleTreeRows(nodes,children,expanded,query?filterTree(nodes,query,children):null)
    const topologyChanged=nextRows.length!==previousRows.length||nextRows.some((row,i)=>row.node.id!==previousRows[i]?.node.id)
    // Capture visibility before replacing either the old geometry or the row DOM.
    const visibleFocus=topologyChanged?visibleFocusedKey(active):undefined
    rows=nextRows
    // Build navigation indices only when the visible topology changes.
    indices=new Map(rows.map((row,index)=>[row.node.id,index]))
    available=rows.filter(row=>!row.node.disabled)
    enabledIndices=new Map(available.map((row,index)=>[row.node.id,index]))
    firstChildren=new Map()
    for(const row of available)if(row.parent!==null&&!firstChildren.has(row.parent))firstChildren.set(row.parent,row)
    while(focused!==undefined&&!enabledIndices.has(focused)){focused=parents.get(focused)??undefined}
    focused??=available.find(row=>selected.has(row.node.id)||checked.has(row.node.id))?.node.id??available[0]?.node.id
    if(virtual){
      const top=root.scrollTop,index=treeIndexAt(offsets,top),anchor=previousRows[index]?.node.id,delta=top-(offsets[index]??0)
      let invalidated=false
      for(const id of heights.keys()){
        const row=rows[indices.get(id)??-1],previous=measuredPresentations.get(id)
        // Offscreen rows cannot report a change in their measured height.
        // Invalidate only obsolete presentations (e.g. loading -> error).
        if(!row||(!wrappers.has(id)&&(!previous||presentation(row).some((value,i)=>!Object.is(value,previous[i]))))){
          heights.delete(id);measuredPresentations.delete(id);invalidated=true
        }
      }
      updateOffsets()
      if((invalidated||topologyChanged)&&anchor!==undefined)restoreAnchor(anchor,delta)
    }
    renderWindow(true)
    if(destroyed)return
    renderSelection(false)
    if(status){const message=rows.length?'':query?(options.noResultsLabel??'No matching items'):(options.emptyLabel??'No items');status.hidden=rows.length>0;if(status.textContent!==message)status.textContent=message}
    if(destroyed)return
    if(!available.length&&!searchAvailable())setEmptyFallback(true)
    if(hadFocus&&!destroyed&&canRestoreFocus(root,active??undefined)){
      const retry=retryFocus===undefined?undefined:[...window.querySelectorAll<HTMLButtonElement>('[data-tree-retry]')].find(el=>el.dataset.treeRetry===retryFocus)
      if(retry)retry.focus({preventScroll:true})
      else if(focused!==undefined)focus(focused,focused===visibleFocus)
      else if(active!==root||!fallbackAttributes){
        // Native focus() may fail (disabled, hidden, inert, detached search).
        // If a focus handler selected another owner, do not steal it back.
        search?.focus({preventScroll:true})
        if(!destroyed&&search&&activeElementInTree(search)===search)setEmptyFallback(false)
        else if(!destroyed&&focused===undefined&&canRestoreFocus(root,active??undefined)){
          setEmptyFallback(true)
          if(!destroyed&&focused===undefined&&canRestoreFocus(root,active??undefined))root.focus({preventScroll:true})
        }
      }
    }
    // Move focus to the restored row before removing the temporary host stop.
    if(!destroyed&&available.length)setEmptyFallback(false)
    scheduleLoads()
  }
  function renderSelection(recompute=true){
    if(destroyed)return
    if(recompute&&mode==='check')checkStates=checkIndex?.getStates(checked)
    for(const [id,control] of elements){
      if(mode==='single'||mode==='multiple'){
        const state=String(selected.has(id))
        if(control.getAttribute('aria-selected')!==state)control.setAttribute('aria-selected',state)
      }else if(mode==='check'){
        const state=checkStates?.get(id)??'false'
        if(control.getAttribute('aria-checked')===state)continue
        control.setAttribute('aria-checked',state)
        const box=control.querySelector('.palm-ui-tree__check')
        if(box)box.replaceChildren(...(state==='false'?[]:[createNavigationGlyph(doc,state==='true'?'check':'minus',14)]))
      }
    }
  }
  function createRow(row:TreeRow):HTMLElement{
  const item=doc.createElement('div');item.className='palm-ui-tree__item';item.setAttribute('role','presentation')
  const control=doc.createElement('div');control.className='palm-ui-tree__row';control.setAttribute('role','treeitem');control.dataset.treeKey=row.node.id;control.style.setProperty('--palm-ui-tree-depth',String(row.level-1))
  control.tabIndex=row.node.id===focused?0:-1
  control.setAttribute('aria-label',row.node.label+(row.node.description?' '+row.node.description:''))
  for(const [name,value] of Object.entries({level:row.level,posinset:row.position,setsize:row.siblingCount}))control.setAttribute('aria-'+name,String(value))
  if(row.node.disabled)control.setAttribute('aria-disabled','true')
  if(row.branch)control.setAttribute('aria-expanded',String(row.expanded))
  const loadState=loader.state(row.node)
  if(loadState==='loading')control.setAttribute('aria-busy','true')
  if(mode==='single'||mode==='multiple')control.setAttribute('aria-selected',String(selected.has(row.node.id)))
  if(mode==='check')control.setAttribute('aria-checked',checkedState(row.node))
  const expander=doc.createElement('span');expander.className=row.branch?'palm-ui-tree__expander':'palm-ui-tree__expander-placeholder';expander.setAttribute('aria-hidden','true');if(row.branch)expander.append(createNavigationGlyph(doc,'chevron-right',16));control.append(expander)
  if(mode==='check'){const box=doc.createElement('span');box.className='palm-ui-tree__check';box.setAttribute('aria-hidden','true');const state=checkedState(row.node);if(state!=='false')box.append(createNavigationGlyph(doc,state==='true'?'check':'minus',14));control.append(box)}
  const decoration=doc.createElement('span');decoration.className='palm-ui-tree__icon';decoration.setAttribute('aria-hidden','true')
  decoration.append(createNavigationGlyph(doc,row.branch?(row.expanded?'folder-open':'folder'):'file',18))
  control.append(decoration)
  const text=doc.createElement('span');text.className='palm-ui-tree__text';const title=doc.createElement('span');title.textContent=row.node.label;text.append(title)
  if(row.node.description){const description=doc.createElement('span');description.className='palm-ui-tree__description';description.textContent=row.node.description;text.append(description)}
  control.append(text);item.append(control)
  if(row.expanded&&(loadState==='loading'||loadState==='error')){
    const message=doc.createElement('div');message.className='palm-ui-tree__message';message.setAttribute('role','none');message.style.setProperty('--palm-ui-tree-depth',String(row.level))
    const status=doc.createElement('span');status.setAttribute('role','status');status.textContent=loadState==='loading'?(options.loadingLabel??'Loading…'):(options.loadErrorLabel??'Could not load items');message.append(status)
    if(loadState==='error'){
      const button=doc.createElement('button');button.type='button';button.className='palm-ui-button palm-ui-button--ghost';button.dataset.treeRetry=row.node.id;button.textContent=options.retryLabel??'Retry';message.append(button)
    }
    item.append(message)
  }

    elements.set(row.node.id,control)
    return item
  }
  function updateOffsets(){
    offsets=treeOffsets(rows.map(row=>row.node.id),heights,estimate)
    window.style.blockSize=(offsets.at(-1)??0)+'px'
  }
  function presentation(row:TreeRow):readonly unknown[]{
    // Store scalar values, not the mutable node or a freshly allocated TreeRow.
    return [row.node.label,row.node.description,Boolean(row.node.disabled),row.level,
      row.position,row.siblingCount,row.branch,row.expanded,loader.state(row.node)]
  }
  function renderWindow(reconcile=false){
    if(destroyed||windowPatching)return
    // Native removal can dispatch blur before the node is detached.
    // Finish the keyed patch before a nested topology update can remove
    // the same node or replace the row indices being traversed.
    windowPatching=true
    try{patchWindow(reconcile)}finally{windowPatching=false}
    if(!destroyed&&renderPending){renderPending=false;render()}
  }
  function patchWindow(reconcile:boolean){
    if(destroyed)return
    const pinned=focused===undefined?undefined:indices.get(focused)
    const desired=virtual?treeWindowIndices(offsets,root.scrollTop,root.clientHeight||virtual.height,overscan,pinned===undefined?[]:[pinned]):rows.map((_,index)=>index)
    const wanted=new Set(desired.map(i=>rows[i]!.node.id))
    for(const [id,wrapper] of wrappers)if(!wanted.has(id)){
      observer?.unobserve(wrapper);wrapper.remove()
      if(destroyed)return
      wrappers.delete(id);elements.delete(id);presentations.delete(id)
    }
    let cursor:ChildNode|null=window.firstChild
    for(const index of desired){
      const row=rows[index]!,id=row.node.id
      let wrapper=wrappers.get(id)
      const nextPresentation=reconcile||!wrapper?presentation(row):undefined
      if(wrapper&&nextPresentation){
        const previous=presentations.get(id)
        if(!previous||nextPresentation.some((value,i)=>!Object.is(value,previous[i]))){
          if(cursor===wrapper)cursor=wrapper.nextSibling
          observer?.unobserve(wrapper);wrapper.remove()
          if(destroyed)return
          wrappers.delete(id);elements.delete(id);presentations.delete(id);wrapper=undefined
        }
      }
      if(!wrapper){
        wrapper=createRow(row);wrappers.set(id,wrapper)
        presentations.set(id,nextPresentation??presentation(row));observer?.observe(wrapper,{box:'border-box'})
      }
      if(reconcile){
        const control=elements.get(id)!,tabIndex=id===focused?0:-1
        if(control.tabIndex!==tabIndex)control.tabIndex=tabIndex
      }
      if(virtual){const position=offsets[index]+'px';if(wrapper.style.insetBlockStart!==position)wrapper.style.insetBlockStart=position}
      if(wrapper!==cursor)window.insertBefore(wrapper,cursor)
      if(destroyed)return
      cursor=wrapper.nextSibling
    }
  }
  function scheduleWindow(){
    if(!view||destroyed||frame!==undefined)return
    frame=view.requestAnimationFrame(()=>{
      frame=undefined
      if(destroyed)return
      if(pendingMeasurements.size){
        const entries=[...pendingMeasurements.values()]
        pendingMeasurements.clear()
        applyMeasurements(entries)
      }
      renderWindow()
    })
  }
  function queueMeasurements(entries:ResizeObserverEntry[]){
    if(destroyed)return
    // Layout writes and observed-row replacement must not take place during
    // ResizeObserver delivery. Coalesce the latest entries with the next
    // window update, then check wrapper identity against the current tree.
    for(const entry of entries)pendingMeasurements.set(entry.target,entry)
    scheduleWindow()
  }
  function applyMeasurements(entries:ResizeObserverEntry[]){
    if(destroyed||!virtual)return
    const top=root.scrollTop,start=treeIndexAt(offsets,top),anchor=rows[start]?.node.id,delta=top-(offsets[start]??0)
    // Offsets still describe the pre-measurement viewport. Preserve a row
    // that owns actual focus and was revealed, not merely the tab stop:
    // a user who has deliberately scrolled away must keep their scroll.
    const focusKey=visibleFocusedKey(activeElementInTree(root))
    const width=entries.find(entry=>entry.target===root)?.contentRect.width??viewportWidth
    let changed=false
    if(width!==viewportWidth){
      viewportWidth=width
      // Rendered rows report their actual border-box sizes. Only cached
      // offscreen sizes may be stale after a viewport width change.
      for(const id of heights.keys())if(!wrappers.has(id)){heights.delete(id);measuredPresentations.delete(id);changed=true}
    }
    for(const entry of entries){
      const element=entry.target as HTMLElement,key=element.querySelector<HTMLElement>('[data-tree-key]')?.dataset.treeKey
      if(key===undefined||wrappers.get(key)!==element)continue
      // Layout offsets are CSS pixels, not transformed screen coordinates.
      const height=entry.borderBoxSize?.[0]?.blockSize??element.offsetHeight
      if(Number.isFinite(height)&&height>0){
        if((heights.get(key)??estimate)!==height){heights.set(key,height);changed=true}
        const measured=presentations.get(key)
        if(measured&&heights.has(key))measuredPresentations.set(key,measured)
      }
    }
    if(changed){
      updateOffsets()
      if(anchor!==undefined)restoreAnchor(anchor,delta)
      if(focusKey!==undefined&&focused===focusKey&&elements.get(focusKey)===activeElementInTree(root))revealRow(focusKey)
    }
  }
  function scheduleLoads(){
    if(destroyed||loadScheduled||!options.loadChildren)return
    loadScheduled=true
    queueMicrotask(()=>{
      loadScheduled=false
      if(destroyed||query)return
      for(const scheduled of rows){
        // Starting a load synchronously publishes loading state and calls
        // the provider. Either can change the visible topology or query.
        if(destroyed||query)return
        const row=rows[indices.get(scheduled.node.id)??-1]
        if(row?.expanded&&row.node===scheduled.node&&loader.state(row.node)==='idle')void loader.load(row.node)
      }
    })
  }
  function retry(key:string){
    if(destroyed)return
    const node=loader.get(key)
    if(node&&loader.state(node)==='error'){focus(key);void loader.load(node)}
  }
  function visibleFocusedKey(active:Element|null):string|undefined{
    const key=focused
    if(key===undefined||!active||elements.get(key)!==active)return undefined
    if(!virtual)return treeElementInViewport(active)?key:undefined
    const index=indices.get(key)
    return index!==undefined&&treeRowInViewport(offsets[index]!,offsets[index+1]!,root.scrollTop,root.clientHeight)?key:undefined
  }
  function restoreAnchor(key:string,delta:number){
    const index=indices.get(key)
    if(index===undefined)return
    const height=offsets[index+1]!-offsets[index]!
    // Retain the logical row and within-row offset, including after child insertion.
    root.scrollTop=offsets[index]!+Math.max(0,delta<height?delta:height-1)
  }
  function revealRow(key:string){
    const index=indices.get(key)
    if(!virtual||index===undefined)return
    const top=offsets[index]!,bottom=offsets[index+1]!,height=root.clientHeight||virtual.height
    if(top<root.scrollTop||bottom-top>height)root.scrollTop=top
    else if(bottom>root.scrollTop+height)root.scrollTop=bottom-height
  }
  function focus(key?:string,reveal=true){
    if(key===undefined)return
    const row=rows[indices.get(key)??-1]
    if(!row||row.node.disabled)return
    focused=key
    let moveFocus=true
    if(virtual){
      const previous=activeElementInTree(root),owned=window.contains(previous)
      if(reveal)revealRow(key)
      renderWindow()
      if(destroyed)return
      moveFocus=!owned||canRestoreFocus(root,previous??undefined)
    }
    const element=elements.get(key)
    if(!element)return
    for(const [id,node] of elements)node.tabIndex=id===focused?0:-1
    if(!moveFocus||focused!==key)return
    element.focus({preventScroll:true})
    if(reveal&&!virtual)element.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function expand(row:TreeRow,open:boolean){if(destroyed||query||!row.branch||row.node.disabled||expanded.has(row.node.id)===open)return;if(open)expanded.add(row.node.id);else expanded.delete(row.node.id);const ticket=++revision;render();if(!destroyed&&ticket===revision)options.onExpandedChange?.([...expanded])}
  function select(row:TreeRow){
    const key=row.node.id;if(destroyed||row.node.disabled)return
    if(mode==='check'){const group=checkIndex?.getLeaves(key)??[],remove=checkedState(row.node)==='true';if(!group.length)return;for(const id of group){if(remove)checked.delete(id);else checked.add(id)}const ticket=++checkedRevision;revision++;renderSelection();if(!destroyed&&ticket===checkedRevision)options.onCheckedChange?.([...checked])}
    else if(mode!=='none'){if(mode==='single'){if(selected.size===1&&selected.has(key))return;selected=new Set([key])}else if(selected.has(key))selected.delete(key);else selected.add(key);const ticket=++revision;renderSelection();if(!destroyed&&ticket===revision)options.onSelectedChange?.([...selected])}
  }
  function rowFor(event:Event){const target=(event.target as Element|null)?.closest?.('[data-tree-key]');if(!target||!window.contains(target))return undefined;const id=(target as HTMLElement).dataset.treeKey;return id!==undefined&&elements.get(id)===target?rows[indices.get(id)??-1]:undefined}
  function activate(row:TreeRow){if(mode==='none'&&row.branch)expand(row,!row.expanded);else select(row);if(!destroyed)options.onActivate?.(row.node)}
  function click(event:MouseEvent){if(destroyed||event.defaultPrevented)return;const target=(event.target as Element|null)?.closest?.<HTMLElement>('[data-tree-retry]');if(target&&window.contains(target)){retry(target.dataset.treeRetry!);return}const row=rowFor(event);if(!row||row.node.disabled)return;const ticket=revision;focus(row.node.id);if(destroyed||ticket!==revision||rowFor(event)!==row)return;if((event.target as Element).closest('.palm-ui-tree__expander'))expand(row,!row.expanded);else activate(row)}
  function key(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return
    const row=rowFor(event);if(!row||row.node.disabled||event.target!==elements.get(row.node.id))return
    const list=available,index=enabledIndices.get(row.node.id);if(index===undefined)return
    const rtl=doc.defaultView?.getComputedStyle(root).direction==='rtl'
    switch(event.key){
      case 'ArrowDown':focus(list[index+1]?.node.id);break
      case 'ArrowUp':focus(list[index-1]?.node.id);break
      case 'Home':focus(list[0]?.node.id);break
      case 'End':focus(list.at(-1)?.node.id);break
      case rtl?'ArrowLeft':'ArrowRight':if(!row.expanded)expand(row,true);else if(loader.state(row.node)==='error')retry(row.node.id);else focus(firstChildren.get(row.node.id)?.node.id);break
      case rtl?'ArrowRight':'ArrowLeft':if(row.expanded&&!query)expand(row,false);else focus(row.parent??undefined);break
      case ' ':select(row);break
      case 'Enter':activate(row);break
      default:return
    }
    event.preventDefault()
  }
  function focusin(event:FocusEvent){const row=rowFor(event);const retry=(event.target as HTMLElement|null)?.dataset.treeRetry;const key=row&&!row.node.disabled?row.node.id:retry;if(key===undefined)return;focused=key;for(const [id,el] of elements)el.tabIndex=id===focused?0:-1}
  function setQuery(value:string){
    if(destroyed)return
    if(search&&search.value!==value)search.value=value
    const next=value.trim().toLocaleLowerCase()
    if(next===query)return
    query=next;revision++;render()
  }
  function searchChanged(){if(search)setQuery(search.value)}
  function searchKey(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.key!=='ArrowDown'||focused===undefined)return
    event.preventDefault();focus(focused)
  }
  function restoreAttribute(element:Element,name:string,value:string|null|undefined){if(value===null||value===undefined)element.removeAttribute(name);else element.setAttribute(name,value)}
  function destroy(){
    if(destroyed)return
    destroyed=true;loader.destroy();observer?.disconnect();pendingMeasurements.clear()
    if(frame!==undefined)view?.cancelAnimationFrame(frame)
    root.removeEventListener('scroll',scheduleWindow);view?.removeEventListener('resize',scheduleWindow)
    if(virtual){root.toggleAttribute('data-virtual',originalVirtual);root.style.maxBlockSize=originalMaxHeight}
    root.removeEventListener('click',click);root.removeEventListener('keydown',key);root.removeEventListener('focusin',focusin)
    search?.removeEventListener('input',searchChanged);search?.removeEventListener('keydown',searchKey)
    if(search){restoreAttribute(search,'aria-controls',searchControls);mountedSearch.delete(search)}
    if(status){restoreAttribute(status,'role',statusRole);status.hidden=statusHidden??false;status.textContent=statusText??null;mountedStatus.delete(status)}
    setEmptyFallback(false)
    for(const [name,value] of rootAttributes)restoreAttribute(root,name,value)
    if(!hadListClass)root.classList.remove('palm-ui-tree__list')
    window.remove();elements.clear();wrappers.clear();presentations.clear();heights.clear();measuredPresentations.clear();indices.clear();enabledIndices.clear();firstChildren.clear();rows=[];available=[];mountedTrees.delete(root)
  }
  mountedTrees.add(root);if(search)mountedSearch.add(search);if(status)mountedStatus.add(status)
  try{
    if(virtual){
      if(view?.ResizeObserver){observer=new view.ResizeObserver(queueMeasurements);observer.observe(root)}
      root.addEventListener('scroll',scheduleWindow,{passive:true})
      if(!observer)view?.addEventListener('resize',scheduleWindow)
    }
    root.addEventListener('click',click);root.addEventListener('keydown',key);root.addEventListener('focusin',focusin)
    search?.addEventListener('input',searchChanged);search?.addEventListener('keydown',searchKey)
    render()
  }catch(error){destroy();throw error}
  return {get expanded(){return [...expanded]},get selected(){return [...selected]},get checked(){return [...checked]},get visibleCount(){return rows.length},setExpanded(value){if(!destroyed){expanded=keys(value);revision++;render()}},setSelected(value){if(!destroyed){selected=selectionKeys(value);revision++;renderSelection()}},setChecked(value){if(!destroyed){checked=keys(value);revision++;checkedRevision++;renderSelection()}},setQuery,retry,destroy}
}
