import { nextTab, tabStop } from './tabs.js'

export interface TabElements {readonly value:string;readonly tab:HTMLButtonElement;readonly panel:HTMLElement}
export interface TabsOptions {readonly value?:string|null;readonly onChange?:(value:string)=>void}
export interface TabsBinding {readonly value:string|null;setValue(value:string|null):void;refresh():void;destroy():void}
/** Bind existing Palm tablist, tabs, indicator (optional) and uniquely identified panels. */
export function mountTabs(root:HTMLElement,tablist:HTMLElement,entries:readonly TabElements[],options:TabsOptions={}):TabsBinding{
  const items=[...entries],ids=new Set<string>(),values=new Set<string>(),elements=new Set<HTMLElement>()
  if(!root.contains(tablist))throw new TypeError('Tablist must belong to root')
  for(const item of items){
    if(!tablist.contains(item.tab)||!root.contains(item.panel)||tablist.contains(item.panel)||!item.tab.id||!item.panel.id||ids.has(item.tab.id)||ids.has(item.panel.id)||item.tab.id===item.panel.id||values.has(item.value)||elements.has(item.tab)||elements.has(item.panel))throw new TypeError('Invalid or duplicate tab markup')
    ids.add(item.tab.id);ids.add(item.panel.id);values.add(item.value);elements.add(item.tab);elements.add(item.panel)
  }
  let value=options.value===undefined?(items.find(x=>x.tab.getAttribute('aria-selected')==='true')??items.find(x=>!x.tab.disabled))?.value??null:options.value
  if(value!==null&&!values.has(value))throw new RangeError('Unknown tab')
  let destroyed=false
  const indicator=tablist.querySelector<HTMLElement>('.palm-ui-tabs__indicator')
  const view=root.ownerDocument.defaultView
  let frame:number|undefined
  const records=()=>items.map(x=>({...x,disabled:x.tab.disabled}))
  function measure(){
    frame=undefined;if(destroyed||!indicator)return
    const selected=items.find(item=>item.value===value)
    indicator.hidden=!selected
    if(!selected)return
    const parent=tablist.getBoundingClientRect(),target=selected.tab.getBoundingClientRect()
    const scaleX=parent.width/(tablist.offsetWidth||1)||1,scaleY=parent.height/(tablist.offsetHeight||1)||1
    const x=(target.left-parent.left)/scaleX-tablist.clientLeft+tablist.scrollLeft,y=(target.top-parent.top)/scaleY-tablist.clientTop+tablist.scrollTop
    for(const [name,n] of Object.entries({x,y,width:target.width/scaleX,'height-rect':target.height/scaleY}))indicator.style.setProperty('--palm-tabs-'+name,n+'px')
    indicator.toggleAttribute('data-disabled',selected.tab.disabled)
  }
  function schedule(){if(!destroyed&&view&&frame===undefined)frame=view.requestAnimationFrame(measure)}
  function refresh(){
    if(destroyed)return
    tablist.setAttribute('role','tablist')
    const stop=tabStop(records(),value??'')
    const focused=root.ownerDocument.activeElement
    const hiding=items.find(x=>x.value!==value&&x.panel.contains(focused))
    if(hiding)items[stop]?.tab.focus({preventScroll:true})
    for(const [index,{tab,panel,value:key}] of items.entries()){
      const selected=key===value
      tab.type='button';tab.setAttribute('role','tab');tab.setAttribute('aria-controls',panel.id);tab.setAttribute('aria-selected',String(selected));tab.tabIndex=index===stop?0:-1
      panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);panel.hidden=!selected
    }
    schedule()
  }
  function setValue(next:string|null){if(destroyed)return;if(next!==null&&!values.has(next))throw new RangeError('Unknown tab');value=next;refresh()}
  function activate(item:TabElements){if(destroyed||item.tab.disabled||item.value===value)return;setValue(item.value);options.onChange?.(item.value)}
  const cleanup:(()=>void)[]=[]
  for(const item of items){
    const click=()=>activate(item)
    function key(event:KeyboardEvent){
      if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
      const next=nextTab(records(),item.value,event.key,view?.getComputedStyle(tablist).direction==='rtl')
      if(!next)return
      event.preventDefault();activate(next)
      if(!destroyed)next.tab.focus()
    }
    item.tab.addEventListener('click',click);item.tab.addEventListener('keydown',key)
    cleanup.push(()=>{item.tab.removeEventListener('click',click);item.tab.removeEventListener('keydown',key)})
  }
  const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(schedule)
  observer?.observe(tablist);for(const {tab} of items)observer?.observe(tab)
  if(!observer)view?.addEventListener('resize',schedule)
  refresh()
  return {get value(){return value},setValue,refresh,destroy(){if(destroyed)return;destroyed=true;observer?.disconnect();view?.removeEventListener('resize',schedule);if(frame!==undefined)view?.cancelAnimationFrame(frame);for(const dispose of cleanup)dispose()}}
}
