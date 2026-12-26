import { activeElementInTree, canRestoreFocus, listenOutsideInteraction } from '@palmui/core'
import { mountDialog, type DialogBinding } from '@palmui/modal'
import { mountNavMenu, type NavMenuElements, type NavMenuOptions } from './menu-binding.js'

export interface NavMenuDrawerElements {
  readonly dialog: HTMLDialogElement
  readonly panel: HTMLElement
  readonly host: HTMLElement
}
export interface ResponsiveNavMenuElements {
  readonly root: HTMLElement
  readonly desktopHost: HTMLElement
  /** One movable subtree containing the registered navigation entries and optional actions. */
  readonly content: HTMLElement
  readonly toggle: HTMLButtonElement
  readonly inlineHost: HTMLElement
  readonly drawer?: NavMenuDrawerElements
}
export interface ResponsiveNavMenuOptions extends Omit<NavMenuOptions, 'mode'> {
  readonly mobileBreakpoint?: number
  readonly mobileMode?: 'drawer' | 'inline'
  readonly defaultMobileOpen?: boolean
  readonly openLabel?: string
  readonly closeLabel?: string
  readonly onMobileOpenChange?: (open: boolean) => void
}
export interface ResponsiveNavMenuBinding {
  readonly mobile: boolean
  readonly mobileOpen: boolean
  readonly open: string | null
  readonly value: string | null
  readonly activeValue: string | null
  setOpen(value: string | null): void
  setValue(value: string | null): void
  setCurrentPath(path?: string): void
  setMobileOpen(open: boolean): void
  refresh(): void
  destroy(): void
}
const mounted = new WeakSet<HTMLElement>()
/** Responsive enhancement of caller-owned markup; a single subtree is moved, never cloned. */
export function mountResponsiveNavMenu(elements: ResponsiveNavMenuElements, entries: readonly NavMenuElements[], options: ResponsiveNavMenuOptions = {}): ResponsiveNavMenuBinding {
  const {root,desktopHost,content,toggle,inlineHost,drawer}=elements
  const view=root.ownerDocument.defaultView
  const items=[...entries]
  const mode=options.mobileMode??(drawer?'drawer':'inline')
  if(!view||mounted.has(root)||content.parentElement!==desktopHost||!root.contains(desktopHost)||!root.contains(inlineHost)||!root.contains(toggle)||
     desktopHost===inlineHost||desktopHost.contains(inlineHost)||inlineHost.contains(desktopHost)||desktopHost.contains(toggle)||inlineHost.contains(toggle)||
     !inlineHost.id||items.some(item=>!content.contains(item.trigger)||(item.panel&&!content.contains(item.panel)))||
     (mode==='drawer'&&!drawer)||(drawer&&(!root.contains(drawer.dialog)||!drawer.dialog.contains(drawer.panel)||!drawer.panel.contains(drawer.host)||
       drawer.dialog.contains(desktopHost)||drawer.dialog.contains(inlineHost)||drawer.dialog.contains(toggle)||!drawer.dialog.id))) {
    throw new TypeError('Invalid responsive navigation markup')
  }
  const breakpoint=options.mobileBreakpoint??600
  if(!Number.isFinite(breakpoint)||breakpoint<0)throw new RangeError('Invalid mobile breakpoint')
  const originalParent=desktopHost,nextSibling=content.nextSibling
  const saved=new Map<Element,Map<string,string|null>>()
  function remember(element:Element,...names:string[]){
    const attrs=new Map<string,string|null>();for(const name of names)attrs.set(name,element.getAttribute(name))
    saved.set(element,attrs)
  }
  remember(root,'data-mobile','data-native-mobile','data-native-inline')
  remember(desktopHost,'hidden');remember(inlineHost,'hidden');remember(content,'data-native-nav-content')
  remember(toggle,'type','hidden','aria-label','aria-expanded','aria-controls','aria-haspopup')
  let mobile=false,mobileOpen=false,firstMobile=true,destroyed=false,silent=false
  let dialogBinding:DialogBinding|undefined,unsubscribe:(()=>void)|undefined,observer:ResizeObserver|undefined
  const cleanups:(()=>void)[]=[]
  let stopOutside:(()=>void)|undefined,outsideTree:Node|undefined
  function syncOutside(){
    const tree=!destroyed&&root.isConnected&&mobile&&mode==='inline'&&mobileOpen?root.getRootNode():undefined
    if(outsideTree===tree&&stopOutside)return
    stopOutside?.();stopOutside=undefined;outsideTree=tree
    if(tree)stopOutside=listenOutsideInteraction([root],()=>setMobile(false,true))
  }
  const menu=mountNavMenu(root,items,{...options,mode:'popover',open:null,onSelect(value,event){
    options.onSelect?.(value,event)
    const action=(event.target as Element|null)?.closest?.<HTMLElement>('[data-close-on-select]')
    if(mobile&&action?.dataset.closeOnSelect!=='false')setMobile(false,true)
  }})
  function restore(){
    for(const [element,attrs] of saved)for(const [name,value] of attrs){
      if(value===null)element.removeAttribute(name);else element.setAttribute(name,value)
    }
  }
  function updateToggle(){
    toggle.hidden=!mobile
    toggle.setAttribute('aria-expanded',String(mobileOpen))
    toggle.setAttribute('aria-label',mobileOpen?(options.closeLabel??'Close menu'):(options.openLabel??'Open menu'))
    toggle.setAttribute('aria-controls',mode==='drawer'&&drawer?drawer.dialog.id:inlineHost.id)
    if(mode==='drawer')toggle.setAttribute('aria-haspopup','dialog');else toggle.removeAttribute('aria-haspopup')
    root.toggleAttribute('data-native-mobile',mobile)
    root.toggleAttribute('data-mobile',mobile)
    desktopHost.hidden=mobile
    inlineHost.hidden=!mobile||mode!=='inline'||!mobileOpen
  }
  function publish(next:boolean,notify:boolean){
    // A modal state subscriber can destroy or replace this binding while
    // setOpen is still unwinding. Never write into a retired presentation.
    if(destroyed)return
    if(mobileOpen===next){updateToggle();syncOutside();return}
    mobileOpen=next
    if(!next)menu.setOpen(null)
    updateToggle();syncOutside()
    if(notify&&!destroyed)options.onMobileOpenChange?.(next)
  }
  function setMobile(next:boolean,notify=false,restore=false){
    if(destroyed||!mobile)return
    if(mode==='drawer'&&dialogBinding){
      const previous=silent;silent=!notify
      try{
        dialogBinding.controller.setOpen(next)
        publish(dialogBinding.controller.getSnapshot().open,notify)
      }finally{silent=previous}
    }else{
      const active=activeElementInTree(root)
      const restoreFocus=!next&&(restore||inlineHost.contains(active))
      publish(next,notify)
      if(restoreFocus&&!destroyed&&mobile&&!mobileOpen&&canRestoreFocus(root,active??undefined))toggle.focus({preventScroll:true})
    }
  }
  function refresh(){
    if(destroyed)return
    syncOutside()
    const width=root.getBoundingClientRect().width
    if(width<=0)return
    // Identical strict, fractional border-box breakpoint as the Vue adapter.
    const next=width<breakpoint
    if(next===mobile)return
    const active=activeElementInTree(root)
    const hadFocus=content.contains(active)||toggle===active||!!drawer?.dialog.contains(active)
    menu.setOpen(null)
    if(!next){
      // A breakpoint crossing is a presentation change, not a close animation.
      // Release the top layer and its scroll lock before moving the subtree.
      const previous=silent;silent=true
      try{dialogBinding?.controller.forceClose('native')}finally{silent=previous}
      // Native focus restoration can already have replaced this binding.
      if(destroyed)return
      mobileOpen=false
      originalParent.insertBefore(content,nextSibling?.parentNode===originalParent?nextSibling:null)
      // Custom-element reactions can destroy or replace the binding while
      // its caller-owned subtree is being moved.
      if(destroyed)return
      mobile=false;menu.setMode('popover');updateToggle();syncOutside()
      // Native dialog close can restore focus to the toggle we are retiring.
      // Treat that as navigation-owned focus, not as an application handoff.
      // A new focus elsewhere (including an enclosing tree) still wins.
      const previousFocus=mode==='drawer'&&activeElementInTree(root)===toggle?toggle:active??undefined
      if(hadFocus&&!destroyed&&canRestoreFocus(root,previousFocus))items.find(item=>!item.trigger.matches(':disabled,[aria-disabled="true"]'))?.trigger.focus({preventScroll:true})
    }else{
      mobile=true;menu.setMode('inline')
      ;(mode==='drawer'?drawer!.host:inlineHost).append(content)
      if(destroyed)return
      updateToggle()
      if(hadFocus&&!destroyed&&canRestoreFocus(root,active??undefined))toggle.focus({preventScroll:true})
      if(firstMobile){firstMobile=false;if(options.defaultMobileOpen)setMobile(true)}
    }
  }
  function click(event:MouseEvent){if(!event.defaultPrevented&&!toggle.matches(':disabled,[aria-disabled="true"]'))setMobile(!mobileOpen,true)}
  function key(event:KeyboardEvent){
    if(!mobile||mode!=='inline'||!mobileOpen||event.key!=='Escape'||event.defaultPrevented||event.isComposing)return
    event.preventDefault();event.stopPropagation();setMobile(false,true,true)
  }
  function destroy(){
    if(destroyed)return
    destroyed=true
    observer?.disconnect();unsubscribe?.()
    for(const dispose of cleanups)dispose()
    dialogBinding?.destroy()
    menu.destroy()
    originalParent.insertBefore(content,nextSibling?.parentNode===originalParent?nextSibling:null)
    restore();mounted.delete(root)
  }
  try{
    mounted.add(root)
    content.setAttribute('data-native-nav-content','')
    toggle.type='button'
    if(mode==='drawer'&&drawer){
      dialogBinding=mountDialog(drawer.dialog,{panel:drawer.panel,initialFocus:()=>items.find(item=>!item.trigger.matches(':disabled,[aria-disabled="true"]'))?.trigger??null})
      unsubscribe=dialogBinding.controller.subscribe(()=>{
        if(destroyed)return
        publish(dialogBinding!.controller.getSnapshot().open,!silent)
      })
    }
    toggle.addEventListener('click',click);root.addEventListener('keydown',key)
    cleanups.push(()=>{toggle.removeEventListener('click',click);root.removeEventListener('keydown',key)})
    cleanups.push(()=>{stopOutside?.();stopOutside=undefined;outsideTree=undefined})
    if(view.ResizeObserver){observer=new view.ResizeObserver(refresh);observer.observe(root)}
    else{view.addEventListener('resize',refresh);cleanups.push(()=>view.removeEventListener('resize',refresh))}
    updateToggle();refresh()
    if(options.open!==undefined&&(!mobile||mobileOpen))menu.setOpen(options.open)
  }catch(error){destroy();throw error}
  return {get mobile(){return mobile},get mobileOpen(){return mobileOpen},get open(){return menu.open},get value(){return menu.value},get activeValue(){return menu.activeValue},setValue(value){if(!destroyed)menu.setValue(value)},setCurrentPath(path){if(!destroyed)menu.setCurrentPath(path)},setOpen(value){if(!destroyed&&(!mobile||mobileOpen))menu.setOpen(value)},setMobileOpen(next){setMobile(next)},refresh,destroy}
}
