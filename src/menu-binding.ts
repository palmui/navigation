import { activeElementInTree, canRestoreFocus } from '@palmui/core'
import { observeAnchoredPosition, showNativePopover, hideNativePopover, listenOutside, type Positioner, type Alignment } from '@palmui/popover'
import { effectiveMenuValue, activeMenuRoot, type MenuItem } from './menu.js'
import { measureIndicatorRect } from './indicator.js'
export interface NavMenuElements{
  readonly value:string
  readonly trigger:HTMLElement
  readonly panel?:HTMLElement
  readonly content?:HTMLElement
  readonly href?:string
}
export type NativeNavMenuIndicator = 'pill' | 'underline' | 'underline-reveal' | 'none'
export interface NavMenuOptions{
  readonly open?:string|null
  readonly mode?:'popover'|'inline'
  readonly value?:string|null
  readonly currentPath?:string
  readonly indicator?:NativeNavMenuIndicator
  readonly underlineOrigin?:'left'|'center'|'right'
  readonly track?:HTMLElement
  readonly indicatorElement?:HTMLElement
  readonly anchor?:HTMLElement
  readonly align?:Alignment
  readonly scrollBehavior?:'dismiss'|'reposition'
  readonly onValueChange?:(value:string)=>void
  readonly delayDuration?:number
  readonly skipDelayDuration?:number
  readonly closeDelay?:number
  readonly onOpenChange?:(value:string|null)=>void
  readonly onSelect?:(value:string,event:MouseEvent)=>void
}
export interface NavMenuBinding{readonly open:string|null;readonly value:string|null;readonly activeValue:string|null;setOpen(value:string|null):void;setValue(value:string|null):void;setCurrentPath(path?:string):void;setMode(mode:'popover'|'inline'):void;destroy():void}
const focusSelector='a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]'
const available=(el:HTMLElement)=>!el.matches(':disabled,[aria-disabled="true"]')&&!el.closest('[hidden],[inert]')&&!!el.getClientRects().length&&el.ownerDocument.defaultView?.getComputedStyle(el).visibility==='visible'
const focusables=(root:HTMLElement)=>[...root.querySelectorAll<HTMLElement>(focusSelector)].filter(available)
// Arrow navigation may use programmatically focusable entries; Tab may not.
const tabbables=(root:HTMLElement)=>focusables(root).filter(element=>element.tabIndex>=0)
const modifiedLink=(element:HTMLElement,event:MouseEvent)=>element.matches('a[href]')&&(event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)
const delay=(value:number|undefined,fallback:number)=>Number.isFinite(value)?Math.max(0,Math.min(value!,2147483647)):fallback
/** Native website navigation. Links keep their normal semantics; popup positioning is shared with @palmui/popover. */
export function mountNavMenu(root:HTMLElement,entries:readonly NavMenuElements[],options:NavMenuOptions={}):NavMenuBinding{
  const items=[...entries],ids=new Set<string>(),keys=new Set<string>(),elements=new Set<HTMLElement>()
  for(const item of items){
    const {trigger,panel,content,value}=item
    if(!root.contains(trigger)||keys.has(value)||elements.has(trigger)||!trigger.id||ids.has(trigger.id)||
       (panel&&(!root.contains(panel)||panel.contains(trigger)||trigger.contains(panel)||!panel.id||panel.id===trigger.id||ids.has(panel.id)||elements.has(panel)||trigger.tagName!=='BUTTON'||!content||!panel.contains(content)))||(!panel&&content))throw new TypeError('Invalid native navigation markup')
    keys.add(value);ids.add(trigger.id);elements.add(trigger)
    if(panel){ids.add(panel.id);elements.add(panel)}
  }
  const track=options.track??root.querySelector<HTMLElement>('.palm-ui-nav-menu__list')??undefined
  const marker=options.indicatorElement??track?.querySelector<HTMLElement>('.palm-ui-nav-menu__indicator')??undefined
  if((options.anchor&&!root.contains(options.anchor))||(track&&!root.contains(track))||(marker&&(!track||!track.contains(marker))))throw new TypeError('Navigation indicator and anchor must belong to root')
  const indicator=options.indicator??root.getAttribute('data-indicator')??'none'
  if(options.indicator)root.setAttribute('data-indicator',options.indicator)
  if(options.underlineOrigin)root.setAttribute('data-underline-origin',options.underlineOrigin)
  let mode=options.mode??'popover',open:string|null=null,destroyed=false
  let value=options.value??null,currentPath=options.currentPath,hovered:string|null=null,frame:number|undefined
  let lastIndicatorTarget:HTMLElement|undefined
  const view=root.ownerDocument.defaultView
  const actions=new Map(items.map(item=>[item.value,[...item.panel?.querySelectorAll<HTMLElement>('[data-nav-value]')??[]]]))
  const href=(element:HTMLElement)=>element.getAttribute('data-nav-href')??element.getAttribute('href')??undefined
  const models:MenuItem[]=items.map(item=>({value:item.value,href:item.href??href(item.trigger),panel:item.panel?{groups:[{items:(actions.get(item.value)??[]).map(el=>({value:el.dataset.navValue!,href:href(el)}))}]}:undefined}))
  const active=()=>effectiveMenuValue(models,currentPath,value)
  let timer:ReturnType<typeof setTimeout>|undefined,positioner:Positioner|undefined,lastClosed=-Infinity
  const cleanup:(()=>void)[]=[]
  let stopOutside:(()=>void)|undefined,outsideTree:Node|undefined
  function ensureOutside(){
    const tree=root.isConnected?root.getRootNode():undefined
    if(outsideTree===tree&&stopOutside)return
    stopOutside?.();stopOutside=undefined;outsideTree=tree
    if(tree)stopOutside=listenOutside(root,()=>{hovered=null;change(null,false,true);renderActive()})
  }
  const itemFor=(value:string|null)=>items.find(item=>item.value===value)
  const enabled=()=>items.filter(item=>available(item.trigger))
  function indicatorValue(){
    const rootValue=activeMenuRoot(models,active())?.value??null
    return indicator==='underline-reveal'?rootValue:hovered??open??rootValue
  }
  function measure(){
    frame=undefined;if(destroyed||!marker||!track)return
    const target=itemFor(indicatorValue())?.trigger
    // Keep the last measured target while fading out; remeasure on layout changes.
    const measuredTarget=target??lastIndicatorTarget
    const rect=mode==='popover'&&(indicator==='pill'||indicator==='underline')&&measuredTarget?measureIndicatorRect(track,measuredTarget):null
    lastIndicatorTarget=rect?measuredTarget:undefined
    marker.toggleAttribute('data-indicator-hidden',!target||!rect)
    if(rect)for(const [name,n] of Object.entries(rect))marker.style.setProperty('--palm-nav-'+name,n+'px')
    marker.hidden=!rect
  }
  function scheduleIndicator(){if(view&&marker&&frame===undefined)frame=view.requestAnimationFrame(measure)}
  function renderActive(){
    if(destroyed)return
    const effective=active(),rootValue=indicatorValue()
    for(const item of items){
      item.trigger.toggleAttribute('data-active',item.value===rootValue)
      if(!item.panel&&item.value===effective)item.trigger.setAttribute('aria-current','page')
      else item.trigger.removeAttribute('aria-current')
      for(const action of actions.get(item.value)??[]){
        const selected=action.dataset.navValue===effective
        action.toggleAttribute('data-active',selected)
        if(selected)action.setAttribute('aria-current','page');else action.removeAttribute('aria-current')
      }
    }
    scheduleIndicator()
  }
  function setValue(next:string|null){if(!destroyed){value=next;renderActive()}}
  function select(next:string,event:MouseEvent){
    // Closing a panel can synchronously retire this binding before selection.
    if(destroyed)return
    options.onSelect?.(next,event)
    if(destroyed)return
    if(value!==next){setValue(next);options.onValueChange?.(next)}
  }
  function cancel(){if(timer!==undefined)clearTimeout(timer);timer=undefined}
  function release(){positioner?.destroy();positioner=undefined}
  function hide(item:NavMenuElements){
    if(!item.panel)return
    hideNativePopover(item.panel);item.panel.hidden=true;item.trigger.setAttribute('aria-expanded','false')
  }
  function show(item:NavMenuElements){
    const {panel,content,trigger}=item;if(!panel||!content)return
    panel.hidden=false;trigger.setAttribute('aria-expanded','true')
    if(mode==='inline'){panel.removeAttribute('popover');panel.style.visibility='visible';return}
    panel.setAttribute('popover','manual');panel.style.visibility='hidden'
    showNativePopover(panel)
    const current=observeAnchoredPosition({anchor:options.anchor??trigger,panel,content,align:options.align??'start',tokenPrefix:'nav-menu',fitAvailableHeight:true,logicalAlignment:true,scrollBehavior:options.scrollBehavior??'reposition',
      onDismiss:()=>{if(open===item.value)change(null,false,true)},
      onPosition(position){panel.style.left=position.left+'px';panel.style.top=position.top+'px';panel.style.width=position.width+'px';panel.style.height=position.height+'px';panel.style.maxHeight=position.maxHeight+'px';panel.style.setProperty('--palm-anchored-content-max-height',position.contentMaxHeight+'px');panel.style.visibility='visible'}
    })
    if(open!==item.value||destroyed)current.destroy();else positioner=current
  }
  function change(value:string|null,restore=false,notify=false){
    cancel();if(destroyed)return false
    ensureOutside()
    const next=itemFor(value)
    if(value!==null&&(!next?.panel||next.trigger.matches(':disabled,[aria-disabled="true"]')))return false
    if(open===value)return true
    const previous=itemFor(open),previousFocus=activeElementInTree(root)
    release();open=value
    if(value===null)hovered=null
    if(previous){hide(previous);lastClosed=Date.now()}
    if(next)show(next)
    renderActive()
    if(restore&&previous&&!open&&!destroyed&&canRestoreFocus(root,previousFocus??undefined))previous.trigger.focus({preventScroll:true})
    // Native popovers may restore focus while closing. Use the resulting focus
    // as the baseline before notifying the application, not the pre-close one.
    const beforeNotify=activeElementInTree(root)
    if(notify&&!destroyed)options.onOpenChange?.(open)
    return !destroyed&&open===value&&canRestoreFocus(root,beforeNotify??undefined)
  }
  function setMode(next:'popover'|'inline'){
    if(destroyed||mode===next)return
    change(null);hovered=null;mode=next;lastIndicatorTarget=undefined
    if(marker)marker.hidden=true
    root.toggleAttribute('data-native-inline',mode==='inline')
    for(const item of items)if(item.panel){
      if(mode==='inline')item.panel.removeAttribute('popover');else item.panel.setAttribute('popover','manual')
      for(const name of ['left','top','width','height','max-height','visibility','--palm-anchored-content-max-height'])item.panel.style.removeProperty(name)
    }
    renderActive()
  }
  function schedule(item:NavMenuElements,event:PointerEvent){
    if(destroyed||mode!=='popover'||event.pointerType!=='mouse'||!item.panel||!available(item.trigger))return
    cancel();const wait=open!==null||Date.now()-lastClosed<delay(options.skipDelayDuration,300)?0:delay(options.delayDuration,150)
    timer=setTimeout(()=>{
      timer=undefined
      if(destroyed||mode!=='popover')return
      // The application may change the caller-owned DOM during the delay.
      if(!root.isConnected||!root.contains(item.trigger)||!item.panel||!root.contains(item.panel)||
        !item.content||!item.panel.contains(item.content)||!available(item.trigger)){
        if(hovered===item.value){hovered=null;renderActive()}
        return
      }
      change(item.value,false,true)
    },wait)
  }
  function leave(event:PointerEvent){
    if(mode!=='popover'||event.pointerType!=='mouse')return
    const target=event.relatedTarget
    if(target instanceof root.ownerDocument.defaultView!.Node&&(items.some(item=>item.trigger.contains(target))||itemFor(open)?.panel?.contains(target)))return
    if(itemFor(open)?.panel?.contains((root.getRootNode() as Document|ShadowRoot).activeElement))return
    hovered=null;renderActive()
    cancel();timer=setTimeout(()=>{
      timer=undefined
      // Focus may enter the panel after the pointer has left its trigger.
      if(!destroyed&&mode==='popover'&&root.isConnected&&!itemFor(open)?.panel?.contains(activeElementInTree(root)))change(null,false,true)
    },delay(options.closeDelay,150))
  }
  function focusPanel(item:NavMenuElements,last=false){
    if(!item.panel)return
    const targets=focusables(item.panel)
    ;(last?targets.at(-1):targets[0])?.focus({preventScroll:true})
  }
  function triggerKey(event:KeyboardEvent,item:NavMenuElements){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return
    const list=enabled(),index=list.indexOf(item),rtl=root.ownerDocument.defaultView?.getComputedStyle(root).direction==='rtl'
    if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
      if(!list.length||index<0)return
      const direction=(event.key==='ArrowRight'?1:-1)*(rtl?-1:1)
      const next=event.key==='Home'?list[0]:event.key==='End'?list.at(-1):list[(index+direction+list.length)%list.length]
      event.preventDefault();next?.trigger.focus();return
    }
    if(item.panel&&['ArrowDown','ArrowUp'].includes(event.key)){
      event.preventDefault();if(change(item.value,false,true)&&open===item.value)focusPanel(item,event.key==='ArrowUp')
    }else if(event.key==='Escape'&&open!==null){event.preventDefault();event.stopPropagation();change(null,true,true)}
    else if(event.key==='Tab'&&!event.shiftKey&&open===item.value&&item.panel){
      const first=tabbables(item.panel)[0]
      if(first){event.preventDefault();first.focus({preventScroll:true})}
    }
  }
  function panelKey(event:KeyboardEvent,item:NavMenuElements){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||!item.panel)return
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();change(null,true,true);return}
    const nodes=event.key==='Tab'?tabbables(item.panel):focusables(item.panel),index=nodes.indexOf(event.target as HTMLElement)
    if(index<0)return
    if(event.key==='Tab'&&event.shiftKey&&index===0){event.preventDefault();change(null,true,true);return}
    if(event.key==='Tab'&&!event.shiftKey&&index===nodes.length-1){
      const list=enabled(),next=list[list.indexOf(item)+1]?.trigger
      if(next){event.preventDefault();if(change(null,false,true))next.focus()}
      return
    }
    if((event.target as HTMLElement).matches('input,select,textarea,[contenteditable="true"]'))return
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      const next=event.key==='Home'?0:event.key==='End'?nodes.length-1:(index+(event.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length
      event.preventDefault();nodes[next]?.focus()
    }
  }
  root.toggleAttribute('data-native-inline',mode==='inline')
  for(const item of items){
    const {trigger,panel}=item
    if(trigger.tagName==='BUTTON')(trigger as HTMLButtonElement).type='button'
    if(panel){
      panel.setAttribute('role','region');panel.setAttribute('aria-labelledby',trigger.id);panel.hidden=true
      trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',panel.id)
      if(mode==='popover')panel.setAttribute('popover','manual');else panel.removeAttribute('popover')
    }
    const click=(event:MouseEvent)=>{if(event.defaultPrevented||!available(trigger)||modifiedLink(trigger,event))return;if(panel)change(open===item.value?null:item.value,false,true);else{change(null,false,true);select(item.value,event)}}
    const key=(event:KeyboardEvent)=>triggerKey(event,item)
    const enter=(event:PointerEvent)=>{if(mode!=='popover'||event.pointerType!=='mouse')return;ensureOutside();cancel();if(!available(trigger)){hovered=null;renderActive();return}if(panel){hovered=item.value;renderActive();schedule(item,event)}else{change(null,false,true);hovered=item.value;renderActive()}}
    trigger.addEventListener('click',click);trigger.addEventListener('keydown',key);trigger.addEventListener('pointerenter',enter);trigger.addEventListener('pointerleave',leave)
    cleanup.push(()=>{trigger.removeEventListener('click',click);trigger.removeEventListener('keydown',key);trigger.removeEventListener('pointerenter',enter);trigger.removeEventListener('pointerleave',leave)})
    if(panel){
      const panelKeydown=(event:KeyboardEvent)=>panelKey(event,item)
      const panelClick=(event:MouseEvent)=>{
        if(event.defaultPrevented)return
        const action=(event.target as Element|null)?.closest?.<HTMLElement>('[data-nav-value]')
        if(!action||!panel.contains(action)||action.matches(':disabled,[aria-disabled="true"]')||modifiedLink(action,event))return
        const previousFocus=activeElementInTree(root)
        select(action.dataset.navValue??'',event)
        if(open===item.value&&action.dataset.closeOnSelect!=='false')change(null,!action.matches('a[href]')&&canRestoreFocus(root,previousFocus??undefined),true)
      }
      panel.addEventListener('keydown',panelKeydown);panel.addEventListener('click',panelClick);panel.addEventListener('pointerenter',cancel);panel.addEventListener('pointerleave',leave)
      cleanup.push(()=>{panel.removeEventListener('keydown',panelKeydown);panel.removeEventListener('click',panelClick);panel.removeEventListener('pointerenter',cancel);panel.removeEventListener('pointerleave',leave)})
    }
  }
  ensureOutside()
  cleanup.push(()=>{stopOutside?.();stopOutside=undefined;outsideTree=undefined})
  if(marker&&track){
    marker.setAttribute('aria-hidden','true');marker.hidden=true
    if(view?.ResizeObserver){
      const observer=new view.ResizeObserver(scheduleIndicator);observer.observe(track)
      for(const item of items)observer.observe(item.trigger)
      cleanup.push(()=>observer.disconnect())
    }else if(view){view.addEventListener('resize',scheduleIndicator);cleanup.push(()=>view.removeEventListener('resize',scheduleIndicator))}
  }
  if(options.open!==undefined)change(options.open)
  renderActive()
  return {get open(){return open},get value(){return value},get activeValue(){return active()},setOpen(value){change(value)},setValue,setCurrentPath(path){if(!destroyed){currentPath=path;renderActive()}},setMode,destroy(){if(destroyed)return;change(null);destroyed=true;cancel();release();if(frame!==undefined)view?.cancelAnimationFrame(frame);if(marker)marker.hidden=true;lastIndicatorTarget=undefined;for(const dispose of cleanup)dispose()}}
}
