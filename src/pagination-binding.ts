import { clampPage, pageCount, paginationItems, pageKey, type PageItem } from './pagination.js'
import { createPaginationDigits } from './pagination-digits.js'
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
  function icon(path:string){
    const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg')
    for(const [name,value] of Object.entries({width:'16',height:'16',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,value)
    const shape=doc.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',path);svg.append(shape);return svg
  }
  function control(old:HTMLElement|undefined,target:number,cls:string,label:string,text:string,unavailable:boolean,direction?:'previous'|'next'){
    const tag=options.hrefForPage&&!unavailable?'a':'button'
    let element=old
    if(!element||element.tagName.toLowerCase()!==tag){
      element=make(tag,'palm-ui-button palm-ui-button--ghost palm-ui-pagination__control '+cls)
      if(direction)element.append(icon(direction==='previous'?'M15 6l-6 6 6 6':'M9 6l6 6 -6 6'))
      element.append(make('span','',text))
      if(old)old.replaceWith(element)
    }
    element.setAttribute('aria-label',label)
    element.dataset.page=String(target)
    if(direction)element.dataset.direction=direction
    if(tag==='a')(element as HTMLAnchorElement).href=options.hrefForPage!(target)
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
    if(destroyed)return
    const focused=layout.contains(doc.activeElement)?doc.activeElement as HTMLElement:null
    if(options.showPrevious!==false)previous=control(previous,page-1,'palm-ui-pagination__arrow',labels?.previous??'Previous',labels?.previous??'Previous',disabled||page<=1,'previous')
    if(options.showNext!==false)next=control(next,page+1,'palm-ui-pagination__arrow',labels?.next??'Next',labels?.next??'Next',disabled||page>=total,'next')
    const children:HTMLElement[]=[]
    if(previous)children.push(previous)
    if(variant==='numbered'&&total){
      const pages=paginationItems(total,page),wanted=new Set(pages)
      list.style.setProperty('--palm-ui-pagination-index',String(pages.indexOf(page)))
      for(const [key,li] of items)if(!wanted.has(key)){li.remove();items.delete(key)}
      for(const key of pages){
        let li=items.get(key)
        if(!li){li=make('li','palm-ui-pagination__item');items.set(key,li)}
        if(typeof key==='number'){
          const name=labels?.pageLabel?.(key)??(typeof labels?.page==='function'?labels.page(key):pageText+' '+key)
          const node=control(li.firstElementChild as HTMLElement|undefined,key,'palm-ui-pagination__page',name,String(key),disabled)
          if(key===page)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current')
          if(node.parentElement!==li)li.append(node)
        }else if(!li.firstChild){
          li.setAttribute('aria-hidden','true');li.append(make('span','palm-ui-pagination__gap','…'))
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
    const status=labels?.status?.(page,total)??`${pageText} ${page} ${ofText} ${total}`
    if(announcement.textContent!==status)announcement.textContent=status
    syncChildren(layout,[...children,counter,announcement])
    if(focused&&(!usable(focused)||doc.activeElement!==focused)){
      if(usable(focused))focused.focus({preventScroll:true})
      else focusCurrent()
    }
  }
  function setPage(value:number){
    if(destroyed)return
    const normalized=clampPage(value,total)
    if(normalized===page)return
    page=normalized;const ticket=++revision;render();return ticket
  }
  function change(target:number){
    if(destroyed||disabled||target<1||target>total||target===page)return
    const ticket=setPage(target)
    if(!destroyed&&ticket!==undefined&&ticket===revision)options.onChange?.(page)
  }
  function click(event:MouseEvent){
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    const target=(event.target as Element|null)?.closest?.('button[data-page]')
    if(target&&layout.contains(target)&&!target.matches(':disabled'))change(Number((target as HTMLElement).dataset.page))
  }
  function key(event:KeyboardEvent){
    if(options.hrefForPage||disabled||destroyed||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    if(event.target!==root&&!(event.target as Element|null)?.closest?.('button[data-page]'))return
    const target=pageKey(event.key,page,total,doc.defaultView?.getComputedStyle(root).direction==='rtl')
    if(target===undefined)return;event.preventDefault();change(target);if(!destroyed)focusCurrent()
  }
  function destroy(){if(destroyed)return;destroyed=true;motion.destroy();mounted.delete(root);layout.removeEventListener('click',click);root.removeEventListener('keydown',key);layout.remove();items.clear()}
  mounted.add(root)
  try{
    root.classList.add('palm-ui-pagination');root.setAttribute('aria-label',labels?.navigation??'Pagination')
    if(root.tagName!=='NAV')root.setAttribute('role','navigation')
    root.dataset.variant=variant;root.dataset.arrows=String(arrows);root.dataset.animated=String(animated);root.tabIndex=-1
    root.append(layout);layout.addEventListener('click',click);root.addEventListener('keydown',key);render()
  }catch(error){destroy();throw error}
  return {get page(){return page},get total(){return total},setPage,setTotal(value){if(!destroyed){const count=pageCount(value);if(count!==total){total=count;page=clampPage(page,total);revision++;render()}}},setDisabled(value){if(!destroyed&&disabled!==value){disabled=value;revision++;render()}},destroy}
}
