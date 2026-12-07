import { observeAnchoredPosition, showNativePopover, hideNativePopover, listenOutside, type Positioner } from '@palmui/popover'
export interface NavMenuElements{
  readonly value:string
  readonly trigger:HTMLElement
  readonly panel?:HTMLElement
  readonly content?:HTMLElement
}
export interface NavMenuOptions{
  readonly open?:string|null
  readonly mode?:'popover'|'inline'
  readonly delayDuration?:number
  readonly skipDelayDuration?:number
  readonly closeDelay?:number
  readonly onOpenChange?:(value:string|null)=>void
  readonly onSelect?:(value:string,event:MouseEvent)=>void
}
export interface NavMenuBinding{readonly open:string|null;setOpen(value:string|null):void;setMode(mode:'popover'|'inline'):void;destroy():void}
const focusSelector='a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]'
const available=(el:HTMLElement)=>!el.matches(':disabled,[aria-disabled="true"]')&&!el.closest('[hidden],[inert]')&&!!el.getClientRects().length&&el.ownerDocument.defaultView?.getComputedStyle(el).visibility==='visible'
const focusables=(root:HTMLElement)=>[...root.querySelectorAll<HTMLElement>(focusSelector)].filter(available)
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
  let mode=options.mode??'popover',open:string|null=null,destroyed=false
  let timer:ReturnType<typeof setTimeout>|undefined,positioner:Positioner|undefined,lastClosed=-Infinity
  const cleanup:(()=>void)[]=[]
  const itemFor=(value:string|null)=>items.find(item=>item.value===value)
  const enabled=()=>items.filter(item=>available(item.trigger))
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
    const current=observeAnchoredPosition({anchor:trigger,panel,content,align:'start',tokenPrefix:'nav-menu',fitAvailableHeight:true,logicalAlignment:true,scrollBehavior:'reposition',
      onDismiss:()=>{if(open===item.value)change(null,false,true)},
      onPosition(position){panel.style.left=position.left+'px';panel.style.top=position.top+'px';panel.style.width=position.width+'px';panel.style.height=position.height+'px';panel.style.maxHeight=position.maxHeight+'px';panel.style.setProperty('--palm-anchored-content-max-height',position.contentMaxHeight+'px');panel.style.visibility='visible'}
    })
    if(open!==item.value||destroyed)current.destroy();else positioner=current
  }
  function change(value:string|null,restore=false,notify=false){
    cancel();if(destroyed)return
    const next=itemFor(value)
    if(value!==null&&(!next?.panel||next.trigger.matches(':disabled,[aria-disabled="true"]')))return
    if(open===value)return
    const previous=itemFor(open)
    release();open=value
    if(previous){hide(previous);lastClosed=Date.now()}
    if(next)show(next)
    if(restore&&previous&&!open)previous.trigger.focus({preventScroll:true})
    if(notify&&!destroyed)options.onOpenChange?.(open)
  }
  function setMode(next:'popover'|'inline'){
    if(destroyed||mode===next)return
    change(null);mode=next;root.toggleAttribute('data-native-inline',mode==='inline')
    for(const item of items)if(item.panel){
      if(mode==='inline')item.panel.removeAttribute('popover');else item.panel.setAttribute('popover','manual')
      for(const name of ['left','top','width','height','max-height','visibility','--palm-anchored-content-max-height'])item.panel.style.removeProperty(name)
    }
  }
  function schedule(item:NavMenuElements,event:PointerEvent){
    if(destroyed||mode!=='popover'||event.pointerType!=='mouse'||!item.panel||!available(item.trigger))return
    cancel();const wait=open!==null||Date.now()-lastClosed<delay(options.skipDelayDuration,300)?0:delay(options.delayDuration,150)
    timer=setTimeout(()=>{timer=undefined;change(item.value,false,true)},wait)
  }
  function leave(event:PointerEvent){
    if(mode!=='popover'||event.pointerType!=='mouse')return
    const target=event.relatedTarget
    if(target instanceof root.ownerDocument.defaultView!.Node&&(items.some(item=>item.trigger.contains(target))||itemFor(open)?.panel?.contains(target)))return
    if(itemFor(open)?.panel?.contains(root.ownerDocument.activeElement))return
    cancel();timer=setTimeout(()=>{timer=undefined;change(null,false,true)},delay(options.closeDelay,150))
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
      event.preventDefault();change(item.value,false,true);if(open===item.value)focusPanel(item,event.key==='ArrowUp')
    }else if(event.key==='Escape'&&open!==null){event.preventDefault();event.stopPropagation();change(null,true,true)}
    else if(event.key==='Tab'&&!event.shiftKey&&open===item.value&&item.panel&&focusables(item.panel).length){
      event.preventDefault();focusPanel(item)
    }
  }
  function panelKey(event:KeyboardEvent,item:NavMenuElements){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||!item.panel)return
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();change(null,true,true);return}
    const nodes=focusables(item.panel),index=nodes.indexOf(event.target as HTMLElement)
    if(index<0)return
    if(event.key==='Tab'&&event.shiftKey&&index===0){event.preventDefault();change(null,true,true);return}
    if(event.key==='Tab'&&!event.shiftKey&&index===nodes.length-1){
      const list=enabled(),next=list[list.indexOf(item)+1]?.trigger
      if(next){event.preventDefault();change(null,false,true);next.focus()}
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
    const click=(event:MouseEvent)=>{if(event.defaultPrevented||!available(trigger))return;if(panel)change(open===item.value?null:item.value,false,true);else{change(null,false,true);options.onSelect?.(item.value,event)}}
    const key=(event:KeyboardEvent)=>triggerKey(event,item)
    const enter=(event:PointerEvent)=>{cancel();if(panel)schedule(item,event);else if(mode==='popover'&&event.pointerType==='mouse')change(null,false,true)}
    trigger.addEventListener('click',click);trigger.addEventListener('keydown',key);trigger.addEventListener('pointerenter',enter);trigger.addEventListener('pointerleave',leave)
    cleanup.push(()=>{trigger.removeEventListener('click',click);trigger.removeEventListener('keydown',key);trigger.removeEventListener('pointerenter',enter);trigger.removeEventListener('pointerleave',leave)})
    if(panel){
      const panelKeydown=(event:KeyboardEvent)=>panelKey(event,item)
      const panelClick=(event:MouseEvent)=>{
        if(event.defaultPrevented)return
        const action=(event.target as Element|null)?.closest?.<HTMLElement>('[data-nav-value]')
        if(!action||!panel.contains(action)||action.matches(':disabled,[aria-disabled="true"]'))return
        options.onSelect?.(action.dataset.navValue??'',event)
        if(action.dataset.closeOnSelect!=='false')change(null,!action.matches('a[href]'),true)
      }
      panel.addEventListener('keydown',panelKeydown);panel.addEventListener('click',panelClick);panel.addEventListener('pointerenter',cancel);panel.addEventListener('pointerleave',leave)
      cleanup.push(()=>{panel.removeEventListener('keydown',panelKeydown);panel.removeEventListener('click',panelClick);panel.removeEventListener('pointerenter',cancel);panel.removeEventListener('pointerleave',leave)})
    }
  }
  cleanup.push(listenOutside(root,()=>change(null,false,true)))
  if(options.open!==undefined)change(options.open)
  return {get open(){return open},setOpen(value){change(value)},setMode,destroy(){if(destroyed)return;change(null);destroyed=true;cancel();release();for(const dispose of cleanup)dispose()}}
}
