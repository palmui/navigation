import { activeElementInTree, canRestoreFocus } from '@palmui/core'
import { clampPage, pageCount, paginationItems, pageKey, type PageItem } from './pagination.js'
import { createPaginationDigits } from './pagination-digits.js'
import { createNavigationGlyph } from './glyphs.js'
import { observePaginationResponsiveFocus } from './pagination-responsive-focus.js'
export interface PaginationOptions {
  readonly total:number;readonly page?:number;readonly disabled?:boolean
  readonly variant?:'numbered'|'compact';readonly showPrevious?:boolean;readonly showNext?:boolean;readonly animated?:boolean
  readonly hrefForPage?:(page:number)=>string
  readonly labels?:{navigation?:string;previous?:string;next?:string;page?:string|((page:number)=>string);of?:string;pageLabel?:(page:number)=>string;status?:(page:number,total:number)=>string}
  readonly onChange?:(page:number)=>void
}
export interface PaginationBinding {readonly page:number;readonly total:number;setPage(page:number):void;setTotal(total:number):void;setDisabled(disabled:boolean):void;destroy():void}
const mounted=new WeakSet<HTMLElement>()
/** Owns generated children, not the supplied navigation element. Native links are never intercepted. */
export function mountPagination(root:HTMLElement,options:PaginationOptions):PaginationBinding {
  if(mounted.has(root))throw new Error('Pagination already mounted')
  const doc=root.ownerDocument
  let total=pageCount(options.total),page=clampPage(options.page??1,total),disabled=options.disabled??false,destroyed=false,revision=0
  let presented={page,total,disabled}
  let patching=false,pendingChange:number|undefined
  const arrows=options.showPrevious!==false||options.showNext!==false
  const variant=arrows?(options.variant??'numbered'):'numbered'
  const animated=options.animated??true,labels=options.labels
  const pageText=typeof labels?.page==='string'?labels.page:'Page',ofText=labels?.of??'of'
  const make=(tag:string,cls:string,text?:string)=>{const el=doc.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=text;return el}
  const layout=make('div','palm-ui-pagination__layout')
  const list=make('ol','palm-ui-pagination__pages')
  const indicator=make('li','palm-ui-pagination__indicator');indicator.setAttribute('aria-hidden','true');list.append(indicator)
  const counter=make('p','palm-ui-pagination__counter');counter.setAttribute('aria-hidden','true')
  const digits=make('span','palm-ui-pagination__digits'),countText=make('span','')
  counter.append(make('span','',pageText),digits,make('span','',ofText),countText)
  const announcement=make('span','palm-ui-pagination__status');announcement.setAttribute('role','status')
  const motion=createPaginationDigits(digits)
  const items=new Map<PageItem,HTMLElement>()
  let previous:HTMLElement|undefined,next:HTMLElement|undefined
  let stopResponsiveFocus:(()=>void)|undefined
  function control(old:HTMLElement|undefined,target:number,cls:string,label:string,text:string,unavailable:boolean,href:string|undefined,direction?:'previous'|'next'){
    const tag=options.hrefForPage&&!unavailable?'a':'button'
    let element=old
    if(!element||element.tagName.toLowerCase()!==tag){
      element=make(tag,'palm-ui-button palm-ui-button--ghost palm-ui-pagination__control '+cls)
      if(direction)element.append(createNavigationGlyph(doc,direction==='previous'?'chevron-left':'chevron-right',16))
      element.append(make('span','',text))
      if(old)old.replaceWith(element)
    }
    element.setAttribute('aria-label',label)
    element.dataset.page=String(target)
    if(direction)element.dataset.direction=direction
    if(tag==='a')(element as HTMLAnchorElement).href=href!
    else {(element as HTMLButtonElement).type='button';(element as HTMLButtonElement).disabled=unavailable}
    return element
  }
  function usable(element:HTMLElement|null|undefined){return Boolean(element?.isConnected&&!element.matches(':disabled')&&element.getClientRects().length)}
  function focusCurrent(){
    const selected=layout.querySelector<HTMLElement>('[aria-current="page"]')
    const fallback=[...layout.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]')].find(usable)
    const target=usable(selected)?selected!:fallback??root
    target.focus({preventScroll:true})
  }
  function syncChildren(parent:HTMLElement,desired:readonly HTMLElement[]){
    const wanted=new Set(desired)
    for(const child of [...parent.children])if(!wanted.has(child as HTMLElement))child.remove()
    let cursor=parent.firstChild
    for(const child of desired){if(child!==cursor)parent.insertBefore(child,cursor);cursor=child.nextSibling}
  }
  function render(){
    if(destroyed||patching)return
    const active=activeElementInTree(root)
    const focused=layout.contains(active)?active as HTMLElement:null
    renderPresentation()
    if(!destroyed&&focused&&(!usable(focused)||activeElementInTree(root)!==focused)&&canRestoreFocus(root,focused)){
      if(usable(focused))focused.focus({preventScroll:true})
      else focusCurrent()
    }
    const change=pendingChange
    pendingChange=undefined
    if(!destroyed&&change!==undefined&&change===revision)options.onChange?.(page)
  }
  function renderPresentation(){
    if(destroyed)return
    // Resolve consumer callbacks before touching the keyed DOM. Any nested
    // setter or destruction retires this render, including its labels and URLs.
    const ticket=revision
    const current=()=>!destroyed&&ticket===revision
    // Consumer callbacks run before DOM mutation. If preparation fails,
    // restore the last presented model, unless a newer action owns it.
    const resolve=<T>(callback:()=>T):T=>{
      try{return callback()}
      catch(error){
        if(current()){
          ;({page,total,disabled}=presented)
          revision++
        }
        throw error
      }
    }
    const previousUnavailable=disabled||page<=1,nextUnavailable=disabled||page>=total
    const href=(target:number,unavailable:boolean)=>!unavailable?resolve(()=>options.hrefForPage?.(target)):undefined
    const previousHref=options.showPrevious!==false?href(page-1,previousUnavailable):undefined
    if(!current())return
    const nextHref=options.showNext!==false?href(page+1,nextUnavailable):undefined
    if(!current())return
    const pages=variant==='numbered'&&total?paginationItems(total,page):[]
    const presentation=new Map<number,{name:string;href:string|undefined}>()
    for(const key of pages)if(typeof key==='number'){
      const label=resolve(()=>labels?.pageLabel?.(key))
      if(!current())return
      const name=label??resolve(()=>typeof labels?.page==='function'?labels.page(key):pageText+' '+key)
      if(!current())return
      const url=href(key,disabled)
      if(!current())return
      presentation.set(key,{name,href:url})
    }
    const status=resolve(()=>labels?.status?.(page,total)??`${pageText} ${page} ${ofText} ${total}`)
    if(!current())return
    const snapshot={page,total,disabled}
    // Native removal and replacement can synchronously dispatch blur.
    // Finish this DOM patch without letting a nested setter remove the
    // same node. Then apply the newest proposal before returning.
    patching=true
    try{
      const {page,total,disabled}=snapshot
      if(options.showPrevious!==false)previous=control(previous,page-1,'palm-ui-pagination__arrow',labels?.previous??'Previous',labels?.previous??'Previous',previousUnavailable,previousHref,'previous')
      if(options.showNext!==false)next=control(next,page+1,'palm-ui-pagination__arrow',labels?.next??'Next',labels?.next??'Next',nextUnavailable,nextHref,'next')
      const children:HTMLElement[]=[]
      if(previous)children.push(previous)
      if(variant==='numbered'&&total){
        const wanted=new Set(pages)
        list.style.setProperty('--palm-ui-pagination-index',String(pages.indexOf(page)))
        for(const [key,li] of items)if(!wanted.has(key)){li.remove();items.delete(key)}
        for(const key of pages){
          let li=items.get(key)
          if(!li){li=make('li','palm-ui-pagination__item');items.set(key,li)}
          if(typeof key==='number'){
            const {name,href}=presentation.get(key)!
            const node=control(li.firstElementChild as HTMLElement|undefined,key,'palm-ui-pagination__page',name,String(key),disabled,href)
            if(key===page)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current')
            if(node.parentElement!==li)li.append(node)
          }else if(!li.firstChild){
            li.setAttribute('aria-hidden','true');const gap=make('span','palm-ui-pagination__gap');gap.append(createNavigationGlyph(doc,'dots',16));li.append(gap)
          }
        }
        syncChildren(list,[indicator,...pages.map(key=>items.get(key)!)])
        children.push(list)
      }else{
        for(const li of items.values())li.remove()
        items.clear()
      }
      if(next)children.push(next)
      motion.update(page,animated)
      countText.textContent=String(total)
      if(announcement.textContent!==status)announcement.textContent=status
      syncChildren(layout,[...children,counter,announcement])
      if(!destroyed)presented=snapshot
    }finally{patching=false}
    if(!destroyed&&ticket!==revision)renderPresentation()
  }
  function setPage(value:number){
    if(destroyed)return
    const normalized=clampPage(value,total)
    if(normalized===page)return
    page=normalized;const ticket=++revision;render();return ticket
  }
  function change(target:number){
    if(destroyed||disabled||target<1||target>total||target===page)return
    const defer=patching,ticket=setPage(target)
    if(!destroyed&&ticket!==undefined&&ticket===revision){
      if(defer)pendingChange=ticket
      else options.onChange?.(page)
    }
  }
  function ownedButton(target:EventTarget|null){
    const button=(target as Element|null)?.closest?.<HTMLButtonElement>('button[data-page]')
    return button&&layout.contains(button)&&!button.matches(':disabled')?button:undefined
  }
  function click(event:MouseEvent){
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    const target=ownedButton(event.target)
    if(target)change(Number(target.dataset.page))
  }
  function key(event:KeyboardEvent){
    if(options.hrefForPage||disabled||destroyed||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    if(event.target!==root&&!ownedButton(event.target))return
    const target=pageKey(event.key,page,total,doc.defaultView?.getComputedStyle(root).direction==='rtl')
    if(target===undefined)return
    const focused=activeElementInTree(root)
    event.preventDefault();change(target)
    if(!destroyed&&!patching&&canRestoreFocus(root,focused??undefined))focusCurrent()
  }
  function destroy(){if(destroyed)return;destroyed=true;stopResponsiveFocus?.();motion.destroy();mounted.delete(root);layout.removeEventListener('click',click);root.removeEventListener('keydown',key);layout.remove();items.clear()}
  mounted.add(root)
  try{
    root.classList.add('palm-ui-pagination');root.setAttribute('aria-label',labels?.navigation??'Pagination')
    if(root.tagName!=='NAV')root.setAttribute('role','navigation')
    root.dataset.variant=variant;root.dataset.arrows=String(arrows);root.dataset.animated=String(animated);root.tabIndex=-1
    root.append(layout);layout.addEventListener('click',click);root.addEventListener('keydown',key);render()
    if(!destroyed)stopResponsiveFocus=observePaginationResponsiveFocus(root,focusCurrent)
  }catch(error){destroy();throw error}
  return {get page(){return page},get total(){return total},setPage,setTotal(value){if(!destroyed){const count=pageCount(value);if(count!==total){total=count;page=clampPage(page,total);revision++;render()}}},setDisabled(value){if(!destroyed&&disabled!==value){disabled=value;revision++;render()}},destroy}
}
