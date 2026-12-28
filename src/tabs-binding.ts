import { activeElementInTree, canRestoreFocus } from '@palmui/core'
import { measureIndicatorRect, revealHorizontalTarget, tabRevealTarget } from './indicator.js'
import { nextTab, tabStop } from './tabs.js'
import { createContentMotion } from './content-motion.js'

export interface TabElements {readonly value:string;readonly tab:HTMLButtonElement;readonly panel:HTMLElement;readonly content?:HTMLElement}
export interface TabsOptions {readonly value?:string|null;readonly animateContent?:boolean;readonly onChange?:(value:string)=>void}
const mountedLists=new WeakSet<HTMLElement>()
const mountedTabs=new WeakSet<HTMLButtonElement>()
const mountedPanels=new WeakSet<HTMLElement>()
export interface TabsBinding {readonly value:string|null;setValue(value:string|null):void;refresh():void;destroy():void}
/** Bind existing Palm tablist, tabs, indicator (optional) and uniquely identified panels. */
export function mountTabs(root:HTMLElement,tablist:HTMLElement,entries:readonly TabElements[],options:TabsOptions={}):TabsBinding{
  const items=[...entries],ids=new Set<string>(),values=new Set<string>(),elements=new Set<HTMLElement>()
  if(root===tablist||!root.contains(tablist)||mountedLists.has(tablist))throw new TypeError('Tablist must belong to root')
  for(const item of items){
    if(item.tab.tagName!=='BUTTON'||mountedTabs.has(item.tab)||mountedPanels.has(item.panel)||item.panel===root||item.panel.contains(tablist)||item.content&&(item.content===item.panel||!item.panel.contains(item.content))||!tablist.contains(item.tab)||!root.contains(item.panel)||tablist.contains(item.panel)||!item.tab.id||!item.panel.id||ids.has(item.tab.id)||ids.has(item.panel.id)||item.tab.id===item.panel.id||values.has(item.value)||elements.has(item.tab)||elements.has(item.panel))throw new TypeError('Invalid or duplicate tab markup')
    ids.add(item.tab.id);ids.add(item.panel.id);values.add(item.value);elements.add(item.tab);elements.add(item.panel)
  }
  for(const item of items)for(let parent=item.panel.parentElement;parent&&parent!==root;parent=parent.parentElement)if(elements.has(parent))throw new TypeError('Tab panels must not contain other tab panels')
  let value=options.value===undefined?(items.find(x=>x.tab.getAttribute('aria-selected')==='true')??items.find(x=>!x.tab.matches(':disabled')))?.value??null:options.value
  if(value!==null&&!values.has(value))throw new RangeError('Unknown tab')
  let destroyed=false,revision=0,presentationRevision=0
  let panelFocus:Element|null=null
  let disabledFocus:HTMLButtonElement|undefined,focusRevision=0
  let animating:HTMLElement|undefined
  const motion=createContentMotion(root,{onAnimating(active){if(active){animating=items.find(item=>item.value===value)?.panel;animating?.setAttribute('data-animating','')}else{const previous=animating;animating=undefined;previous?.removeAttribute('data-animating')}}})
  const indicator=tablist.querySelector<HTMLElement>('.palm-ui-tabs__indicator')
  const viewport=tablist.parentElement?.classList.contains('palm-ui-tabs-scroll')?tablist.parentElement:tablist
  const view=root.ownerDocument.defaultView
  let frame:number|undefined
  const records=()=>items.map(x=>({...x,disabled:x.tab.matches(':disabled')}))
  function measure(){
    frame=undefined;if(destroyed)return
    const selected=items.find(item=>item.value===value)
    if(selected)revealHorizontalTarget(viewport,tabRevealTarget(tablist,selected.tab))
    if(!indicator)return
    indicator.hidden=!selected
    if(!selected)return
    const rect=measureIndicatorRect(tablist,selected.tab)
    indicator.hidden=!rect
    if(!rect)return
    for(const [name,n] of Object.entries({x:rect.x,y:rect.y,width:rect.width,'height-rect':rect.height}))indicator.style.setProperty('--palm-tabs-'+name,n+'px')
    indicator.toggleAttribute('data-disabled',selected.tab.matches(':disabled'))
  }
  function schedule(){if(!destroyed&&view&&frame===undefined)frame=view.requestAnimationFrame(measure)}
  function refresh(){
    if(destroyed)return
    // Native attribute writes can synchronously re-enter refresh/setValue or
    // destroy the binding. A newer presentation owns the entire remaining pass.
    const ticket=++presentationRevision,selection=value
    const current=()=>!destroyed&&ticket===presentationRevision
    const attribute=(element:HTMLElement,name:string,next:string)=>{
      if(element.getAttribute(name)!==next)element.setAttribute(name,next)
      return current()
    }
    const inherited=panelFocus
    const focused=inherited&&canRestoreFocus(root,inherited)?inherited:activeElementInTree(root)
    const focusedPanel=items.find(x=>x.panel.contains(focused))
    // Some engines blur a disabled button synchronously; others retain it
    // until the next focus operation. Recover either kind of lost ownership.
    const lostTab=items.find(x=>x.tab===focused&&x.tab.matches(':disabled'))?.tab??disabledFocus
    const focusTicket=focusRevision
    // Preserve the original panel focus across a transient hide/reselect,
    // but never override a new application focus owner.
    panelFocus=focusedPanel?focused:null
    try{
      if(!attribute(tablist,'role','tablist'))return
      const stop=tabStop(records(),selection??'')
      for(const [index,{tab,panel,value:key}] of items.entries()){
        const selected=key===selection
        if(!attribute(tab,'type','button')||
          !attribute(tab,'role','tab')||
          !attribute(tab,'aria-controls',panel.id)||
          !attribute(tab,'aria-selected',String(selected))||
          !attribute(tab,'tabindex',index===stop?'0':'-1')||
          !attribute(panel,'role','tabpanel')||
          !attribute(panel,'aria-labelledby',tab.id))return
        if(panel.hidden!==!selected)panel.hidden=!selected
        if(!current())return
        if(panel.inert!==!selected)panel.inert=!selected
        if(!current())return
        if(!panel.hasAttribute('tabindex')&&!attribute(panel,'tabindex','0'))return
      }
      const index=items.findIndex(item=>item.value===selection),selected=items[index]
      motion.update(selected?.content??selected?.panel.querySelector<HTMLElement>('.palm-ui-tabs__content')??selected?.panel??null,selection,index,options.animateContent??true)
      if(!current())return
      schedule()
      if(focusedPanel&&canRestoreFocus(root,focused??undefined)){
        if(focusedPanel.value!==selection){
          const target=items[stop]?.tab
          if(target)target.focus({preventScroll:true})
          else{
            if(!tablist.hasAttribute('tabindex')&&!attribute(tablist,'tabindex','-1'))return
            if(current()&&canRestoreFocus(root,focused??undefined))tablist.focus({preventScroll:true})
          }
        }else if(inherited===focused&&activeElementInTree(root)!==focused&&focusedPanel.panel.contains(focused)){
          (focused as HTMLElement|null)?.focus?.({preventScroll:true})
        }
      }else if(!focusedPanel&&lostTab&&focusRevision===focusTicket&&canRestoreFocus(root,lostTab)){
        const target=!lostTab.matches(':disabled')?lostTab:items[tabStop(records(),selection??'')]?.tab
        if(target){target.focus({preventScroll:true});if(current()&&activeElementInTree(root)===target)revealHorizontalTarget(viewport,target)}
        else{
          if(!tablist.hasAttribute('tabindex')&&!attribute(tablist,'tabindex','-1'))return
          if(current()&&focusRevision===focusTicket&&canRestoreFocus(root,lostTab))tablist.focus({preventScroll:true})
        }
      }
      if(current())disabledFocus=undefined
    }finally{panelFocus=inherited}
  }
  function setValue(next:string|null){if(destroyed||value===next)return;if(next!==null&&!values.has(next))throw new RangeError('Unknown tab');value=next;const ticket=++revision;refresh();return ticket}
  function activate(item:TabElements){if(destroyed||item.tab.matches(':disabled')||item.value===value)return;const ticket=setValue(item.value);if(!destroyed&&ticket===revision)options.onChange?.(item.value)}
  const cleanup:(()=>void)[]=[]
  // A new focus owner invalidates the remembered disabled-tab blur, even if
  // that owner subsequently blurs before the application calls refresh().
  const clearDisabledFocus=()=>{disabledFocus=undefined;focusRevision++}
  const focusRoots=new Set([root.ownerDocument,root.getRootNode()])
  for(const scope of focusRoots){scope.addEventListener('focusin',clearDisabledFocus,true);cleanup.push(()=>scope.removeEventListener('focusin',clearDisabledFocus,true))}
  for(const item of items){
    const click=(event:MouseEvent)=>{if(!event.defaultPrevented)activate(item)}
    function key(event:KeyboardEvent){
      if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
      const next=nextTab(records(),item.value,event.key,view?.getComputedStyle(tablist).direction==='rtl')
      if(!next)return
      const focused=activeElementInTree(root)
      event.preventDefault();activate(next)
      if(!destroyed&&value===next.value&&!next.tab.matches(':disabled')&&canRestoreFocus(root,focused??undefined))next.tab.focus()
    }
    const blur=(event:FocusEvent)=>{if(!event.relatedTarget&&item.tab.matches(':disabled'))disabledFocus=item.tab}
    item.tab.addEventListener('click',click);item.tab.addEventListener('keydown',key);item.tab.addEventListener('focusout',blur)
    cleanup.push(()=>{item.tab.removeEventListener('click',click);item.tab.removeEventListener('keydown',key);item.tab.removeEventListener('focusout',blur)})
  }
  const observer=view?.ResizeObserver?new view.ResizeObserver(schedule):undefined
  observer?.observe(tablist);if(viewport!==tablist)observer?.observe(viewport);for(const {tab} of items)observer?.observe(tab)
  if(!observer)view?.addEventListener('resize',schedule)
  mountedLists.add(tablist);for(const {tab,panel} of items){mountedTabs.add(tab);mountedPanels.add(panel)}
  function destroy(){if(destroyed)return;destroyed=true;motion.destroy();mountedLists.delete(tablist);for(const {tab,panel} of items){mountedTabs.delete(tab);mountedPanels.delete(panel)}observer?.disconnect();view?.removeEventListener('resize',schedule);if(frame!==undefined)view?.cancelAnimationFrame(frame);for(const dispose of cleanup)dispose()}
  try{refresh()}catch(error){destroy();throw error}
  return {get value(){return value},setValue,refresh,destroy}
}
