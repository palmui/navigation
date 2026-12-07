import { clampPage, pageCount, paginationItems, pageKey } from './pagination.js'
export interface PaginationOptions {
  readonly total:number;readonly page?:number;readonly disabled?:boolean
  readonly variant?:'numbered'|'compact';readonly showPrevious?:boolean;readonly showNext?:boolean
  readonly hrefForPage?:(page:number)=>string
  readonly labels?:{navigation?:string;previous?:string;next?:string;page?:(page:number)=>string;status?:(page:number,total:number)=>string}
  readonly onChange?:(page:number)=>void
}
export interface PaginationBinding {readonly page:number;readonly total:number;setPage(page:number):void;setTotal(total:number):void;setDisabled(disabled:boolean):void;destroy():void}
/** Owns its generated children, not the supplied navigation element. Native links are never intercepted. */
export function mountPagination(root:HTMLElement,options:PaginationOptions):PaginationBinding {
  const doc=root.ownerDocument
  let total=pageCount(options.total),page=clampPage(options.page??1,total),disabled=options.disabled??false,destroyed=false
  const layout=doc.createElement('div');layout.className='palm-ui-pagination__layout';root.append(layout)
  const arrows=options.showPrevious!==false||options.showNext!==false
  const variant=arrows?(options.variant??'numbered'):'numbered'
  root.classList.add('palm-ui-pagination');root.setAttribute('aria-label',options.labels?.navigation??'Pagination')
  root.dataset.variant=variant;root.dataset.arrows=String(arrows);root.tabIndex=-1
  const labels=options.labels
  const make=(tag:string,cls:string,text?:string)=>{const el=doc.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=text;return el}
  function button(target:number,cls:string,label:string,text:string,unavailable:boolean){
    const control=make(options.hrefForPage&&!unavailable?'a':'button','palm-ui-button palm-ui-button--ghost palm-ui-pagination__control '+cls)
    control.setAttribute('aria-label',label)
    if(control.tagName==='A')(control as HTMLAnchorElement).href=options.hrefForPage!(target)
    else {(control as HTMLButtonElement).type='button';(control as HTMLButtonElement).disabled=unavailable;control.dataset.page=String(target)}
    control.append(make('span','',text));return control
  }
  function render(){
    if(destroyed)return
    const focused=layout.contains(doc.activeElement)
    const previous=options.showPrevious!==false?button(page-1,'palm-ui-pagination__arrow',labels?.previous??'Previous',labels?.previous??'Previous',disabled||page<=1):null
    if(previous)previous.dataset.direction='previous'
    const next=options.showNext!==false?button(page+1,'palm-ui-pagination__arrow',labels?.next??'Next',labels?.next??'Next',disabled||page>=total):null
    if(next)next.dataset.direction='next'
    const children:HTMLElement[]=[]
    if(previous)children.push(previous)
    if(variant==='numbered'&&total){
      const list=make('ol','palm-ui-pagination__pages'),items=paginationItems(total,page)
      list.style.setProperty('--palm-ui-pagination-index',String(items.indexOf(page)))
      const indicator=make('li','palm-ui-pagination__indicator');indicator.setAttribute('aria-hidden','true');list.append(indicator)
      for(const item of items){
        const li=make('li','palm-ui-pagination__item')
        if(typeof item==='number'){
          const control=button(item,'palm-ui-pagination__page',labels?.page?.(item)??'Page '+item,String(item),disabled)
          if(item===page)control.setAttribute('aria-current','page')
          li.append(control)
        }else{li.setAttribute('aria-hidden','true');li.append(make('span','palm-ui-pagination__gap','…'))}
        list.append(li)
      }
      children.push(list)
    }
    if(next)children.push(next)
    const status=labels?.status?.(page,total)??`Page ${page} of ${total}`
    const counter=make('p','palm-ui-pagination__counter',status);counter.setAttribute('aria-hidden','true')
    const announcement=make('span','palm-ui-pagination__status',status);announcement.setAttribute('role','status')
    layout.replaceChildren(...children,counter,announcement)
    if(focused)focusCurrent()
  }
  function focusCurrent(){const selected=layout.querySelector<HTMLElement>('[aria-current="page"]');const fallback=layout.querySelector<HTMLElement>('button:not(:disabled),a[href]');const target=selected?.getClientRects().length&&!selected.matches(':disabled')?selected:fallback?.getClientRects().length?fallback:root;target.focus({preventScroll:true})}
  function setPage(value:number){if(!destroyed){page=clampPage(value,total);render()}}
  function change(target:number){if(destroyed||disabled||target<1||target>total||target===page)return;setPage(target);options.onChange?.(page)}
  function click(event:MouseEvent){
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    const target=(event.target as Element|null)?.closest?.('button[data-page]')
    if(target&&layout.contains(target)&&!target.matches(':disabled'))change(Number((target as HTMLElement).dataset.page))
  }
  function key(event:KeyboardEvent){
    if(options.hrefForPage||disabled||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    const next=pageKey(event.key,page,total,doc.defaultView?.getComputedStyle(root).direction==='rtl')
    if(next===undefined)return;event.preventDefault();change(next);if(!destroyed)focusCurrent()
  }
  layout.addEventListener('click',click);root.addEventListener('keydown',key);render()
  return {get page(){return page},get total(){return total},setPage,setTotal(value){if(!destroyed){total=pageCount(value);page=clampPage(page,total);render()}},setDisabled(value){if(!destroyed){disabled=value;render()}},destroy(){if(destroyed)return;destroyed=true;layout.removeEventListener('click',click);root.removeEventListener('keydown',key);layout.remove()}}
}
