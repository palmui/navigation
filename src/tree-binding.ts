import { filterTree, selectableLeaves, visibleTreeRows, type TreeNode, type TreeRow } from './tree.js'
import { createTreeLoader, type TreeLoadChildren } from './tree-loader.js'
export type TreeSelectionMode='none'|'single'|'multiple'|'check'
export interface TreeViewOptions{
  readonly nodes:readonly TreeNode[];readonly label?:string;readonly selectionMode?:TreeSelectionMode
  readonly expanded?:readonly string[];readonly selected?:readonly string[];readonly checked?:readonly string[]
  readonly onExpandedChange?:(keys:readonly string[])=>void;readonly onSelectedChange?:(keys:readonly string[])=>void;readonly onCheckedChange?:(keys:readonly string[])=>void
  readonly loadChildren?: TreeLoadChildren
  readonly loadingLabel?:string;readonly loadErrorLabel?:string;readonly retryLabel?:string
  readonly onLoadError?:(node:TreeNode,error:unknown)=>void
  readonly onActivate?:(node:TreeNode)=>void
}
/** Native tree renderer; loaded descendants are cached until destroy. */
export interface TreeViewBinding{
  readonly expanded:readonly string[];readonly selected:readonly string[];readonly checked:readonly string[]
  setExpanded(keys:readonly string[]):void;setSelected(keys:readonly string[]):void;setChecked(keys:readonly string[]):void;setQuery(query:string):void;retry(key:string):void;destroy():void
}
export function mountTreeView(root:HTMLElement,options:TreeViewOptions):TreeViewBinding{
  const doc=root.ownerDocument,nodes=options.nodes,mode=options.selectionMode??'single'
  const loader=createTreeLoader<TreeNode>({
    nodes,children:node=>node.children,loadChildren:options.loadChildren,
    onChange(node,state){
      if(state==='loaded'){
        const wasChecked=mode==='check'&&checked.has(node.id)
        leaves=selectableLeaves(nodes,children)
        if(wasChecked&&children(node)?.length){
          checked.delete(node.id)
          for(const id of leaves.get(node.id)??[])checked.add(id)
          options.onCheckedChange?.([...checked])
        }
      }
      render()
    },
    onError(node,error){options.onLoadError?.(node,error)},
  })
  const children=loader.children
  let leaves=selectableLeaves(nodes,children)
  const keys=(list:readonly string[])=>new Set(list.filter(key=>loader.has(key)))
  let expanded=keys(options.expanded??[]),selected=keys(options.selected??[]),checked=keys(options.checked??[])
  let query='',focused:string|undefined,destroyed=false,rows:TreeRow[]=[]
  const elements=new Map<string,HTMLElement>()
  let loadScheduled=false
  const window=doc.createElement('div');window.className='palm-ui-tree__window';window.setAttribute('role','presentation');root.append(window)
  root.classList.add('palm-ui-tree__list');root.setAttribute('role','tree');root.setAttribute('aria-label',options.label??'Tree')
  if(mode==='multiple'||mode==='check')root.setAttribute('aria-multiselectable','true')
  function checkedState(node:TreeNode){const group=leaves.get(node.id)??[];const count=group.filter(id=>checked.has(id)).length;return count>0?(count===group.length?'true':'mixed'):'false'}
  function enabled(){return rows.filter(row=>!row.node.disabled)}
  function render(){
    if(destroyed)return
    const hadFocus=window.contains(doc.activeElement),retryFocus=(doc.activeElement as HTMLElement|null)?.dataset.treeRetry,parents=new Map(rows.map(row=>[row.node.id,row.parent]))
    rows=visibleTreeRows(nodes,children,expanded,query?filterTree(nodes,query,children):null)
    const available=enabled(),availableIds=new Set(available.map(row=>row.node.id))
    while(focused!==undefined&&!availableIds.has(focused)){focused=parents.get(focused)??undefined}
    focused??=available.find(row=>selected.has(row.node.id)||checked.has(row.node.id))?.node.id??available[0]?.node.id
    elements.clear()
    const fragment=doc.createDocumentFragment()
    for(const row of rows){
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
      const expander=doc.createElement('span');expander.className=row.branch?'palm-ui-tree__expander':'palm-ui-tree__expander-placeholder';expander.setAttribute('aria-hidden','true');if(row.branch)expander.textContent='›';control.append(expander)
      if(mode==='check'){const box=doc.createElement('span');box.className='palm-ui-tree__check';box.setAttribute('aria-hidden','true');box.textContent=checkedState(row.node)==='true'?'✓':checkedState(row.node)==='mixed'?'−':'';control.append(box)}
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
      fragment.append(item);elements.set(row.node.id,control)
    }
    window.replaceChildren(fragment)
    if(hadFocus){
      const retry=retryFocus===undefined?undefined:[...window.querySelectorAll<HTMLButtonElement>('[data-tree-retry]')].find(el=>el.dataset.treeRetry===retryFocus)
      if(retry)retry.focus({preventScroll:true});else focus(focused)
    }
    scheduleLoads()
  }
  function scheduleLoads(){
    if(destroyed||loadScheduled||!options.loadChildren)return
    loadScheduled=true
    queueMicrotask(()=>{
      loadScheduled=false
      if(destroyed||query)return
      for(const row of rows)if(row.expanded&&loader.state(row.node)==='idle')void loader.load(row.node)
    })
  }
  function retry(key:string){
    if(destroyed)return
    const node=loader.get(key)
    if(node&&loader.state(node)==='error'){focus(key);void loader.load(node)}
  }
  function focus(key?:string){if(key===undefined)return;const element=elements.get(key);if(!element||element.matches('[aria-disabled="true"]'))return;focused=key;for(const [id,node] of elements)node.tabIndex=id===key?0:-1;element.focus({preventScroll:true});element.scrollIntoView({block:'nearest',inline:'nearest'})}
  function expand(row:TreeRow,open:boolean){if(query||!row.branch||row.node.disabled)return;if(open)expanded.add(row.node.id);else expanded.delete(row.node.id);render();options.onExpandedChange?.([...expanded])}
  function select(row:TreeRow){
    const key=row.node.id;if(row.node.disabled)return
    if(mode==='check'){const group=leaves.get(key)??[],remove=checkedState(row.node)==='true';for(const id of group){if(remove)checked.delete(id);else checked.add(id)}render();options.onCheckedChange?.([...checked])}
    else if(mode!=='none'){if(mode==='single')selected=new Set([key]);else if(selected.has(key))selected.delete(key);else selected.add(key);render();options.onSelectedChange?.([...selected])}
  }
  function rowFor(event:Event){const target=(event.target as Element|null)?.closest?.('[data-tree-key]');return target&&window.contains(target)?rows.find(row=>elements.get(row.node.id)===target):undefined}
  function activate(row:TreeRow){if(mode==='none'&&row.branch)expand(row,!row.expanded);else select(row);options.onActivate?.(row.node)}
  function click(event:MouseEvent){const target=(event.target as Element|null)?.closest?.<HTMLElement>('[data-tree-retry]');if(target&&window.contains(target)){retry(target.dataset.treeRetry!);return}const row=rowFor(event);if(!row||row.node.disabled)return;focus(row.node.id);if((event.target as Element).closest('.palm-ui-tree__expander'))expand(row,!row.expanded);else activate(row)}
  function key(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return
    const row=rowFor(event);if(!row||row.node.disabled||event.target!==elements.get(row.node.id))return
    const list=enabled(),index=list.indexOf(row),rtl=doc.defaultView?.getComputedStyle(root).direction==='rtl'
    switch(event.key){
      case 'ArrowDown':focus(list[index+1]?.node.id);break
      case 'ArrowUp':focus(list[index-1]?.node.id);break
      case 'Home':focus(list[0]?.node.id);break
      case 'End':focus(list.at(-1)?.node.id);break
      case rtl?'ArrowLeft':'ArrowRight':if(!row.expanded)expand(row,true);else if(loader.state(row.node)==='error')retry(row.node.id);else focus(list.find(child=>child.parent===row.node.id)?.node.id);break
      case rtl?'ArrowRight':'ArrowLeft':if(row.expanded&&!query)expand(row,false);else focus(row.parent??undefined);break
      case ' ':select(row);break
      case 'Enter':activate(row);break
      default:return
    }
    event.preventDefault()
  }
  function focusin(event:FocusEvent){const row=rowFor(event);if(!row||row.node.disabled)return;focused=row.node.id;for(const [id,el] of elements)el.tabIndex=id===focused?0:-1}
  root.addEventListener('click',click);root.addEventListener('keydown',key);root.addEventListener('focusin',focusin);render()
  return {get expanded(){return [...expanded]},get selected(){return [...selected]},get checked(){return [...checked]},setExpanded(value){if(!destroyed){expanded=keys(value);render()}},setSelected(value){if(!destroyed){selected=keys(value);render()}},setChecked(value){if(!destroyed){checked=keys(value);render()}},setQuery(value){if(!destroyed){query=value.trim().toLocaleLowerCase();render()}},retry,destroy(){if(destroyed)return;destroyed=true;loader.destroy();root.removeEventListener('click',click);root.removeEventListener('keydown',key);root.removeEventListener('focusin',focusin);window.remove();elements.clear()}}
}
