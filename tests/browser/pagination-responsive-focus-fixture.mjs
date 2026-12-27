export async function mountPaginationResizeAudit({scenario,wide,final},render,shadowCss){
  document.documentElement.style.fontSize=scenario.font+'px'
  document.body.style.margin='16px'
  const makeButton=(id,text)=>{const button=document.createElement('button');button.id=id;button.textContent=text;return button}
  const before=makeButton('before','Before'),after=makeButton('after','After')
  const local=makeButton('local','Local action'),outerAction=makeButton('outer-action','Outer action')
  const outer=document.createElement('div'),host=document.createElement('div')
  host.style.width=wide+'px';host.style.maxWidth='100%'
  let outerTree=null,innerTree=null
  if(scenario.mode&&scenario.mode!=='document'){
    outerTree=outer.attachShadow({mode:scenario.mode})
    const inner=document.createElement('div')
    innerTree=inner.attachShadow({mode:scenario.mode})
    const style=document.createElement('style');style.textContent=shadowCss
    innerTree.append(style,host,local);outerTree.append(inner,outerAction)
  }else outer.append(host,local,outerAction)
  document.body.append(before,outer,after)
  const originalObserver=window.ResizeObserver
  const observed=new Set()
  if(scenario.instrumentObserver)window.ResizeObserver=class {
    constructor(callback){this.inner=new originalObserver(callback);this.targets=new Set()}
    observe(target,...options){this.inner.observe(target,...options);this.targets.add(target);observed.add(target)}
    unobserve(target){this.inner.unobserve(target);this.targets.delete(target);observed.delete(target)}
    disconnect(){this.inner.disconnect();for(const target of this.targets)observed.delete(target);this.targets.clear()}
  }
  if(scenario.noObserver)window.ResizeObserver=undefined
  const changes=[],events=[]
  const binding=await render(host,scenario,changes)
  const root=binding.root
  const list=root.querySelector('.palm-ui-pagination__pages')
  const selected=root.querySelector('[aria-current="page"]')
  const target=scenario.target==='selected'?selected:scenario.target==='neighbor'?root.querySelector('.palm-ui-pagination__page[aria-label="Page 5"]'):scenario.target==='previous'?root.querySelector('[data-direction="previous"]'):before
  const active=()=>innerTree?.activeElement??outerTree?.activeElement??document.activeElement
  const name=element=>element===before?'before':element===after?'after':element===local?'local':element===outerAction?'outer':element===root?'root':element?.dataset?.direction??(element?.matches?.('.palm-ui-pagination__page')?'page-'+element.textContent.trim():element?.tagName)
  function record(event){
    events.push({type:event.type,target:name(event.target),related:name(event.relatedTarget),active:name(active()),rootWidth:root.getBoundingClientRect().width,listRects:list.getClientRects().length,targetRects:target.getClientRects().length})
  }
  const trees=[document,...(outerTree?[outerTree,innerTree]:[])]
  for(const tree of trees){tree.addEventListener('focusin',record,true);tree.addEventListener('focusout',record,true)}
  const observer=originalObserver?new originalObserver(()=>events.push({type:'resize',active:name(active()),listRects:list.getClientRects().length,targetRects:target.getClientRects().length,rootWidth:root.getBoundingClientRect().width})):undefined
  observer?.observe(root);observer?.observe(list)
  let reactions=0,destroyed=false
  const destroyBinding=()=>{if(!destroyed){destroyed=true;binding.destroy()}}
  window.paginationResizeAudit={
    targetFocused:()=>target===active(),
    shrink:()=>{host.style.width=final+'px'},
    expand:()=>{host.style.width=wide+'px'},
    hide:()=>{host.style.display='none'},
    blur:()=>target.blur(),
    focusTarget:()=>target.focus(),
    destroyBinding,
    preventOutsidePointerAndShrink:()=>before.addEventListener('pointerdown',event=>{event.preventDefault();host.style.width=final+'px'},{once:true}),
    preventOutsidePointer:()=>before.addEventListener('pointerdown',event=>event.preventDefault(),{once:true}),
    arm(action){
      target.addEventListener('focusout',()=>{
        if(target.getClientRects().length)return
        reactions++
        if(action==='local'||action==='local-blur'){local.focus();if(action==='local-blur')local.blur()}
        if(action==='outer'||action==='outer-blur'){outerAction.focus();if(action==='outer-blur')outerAction.blur()}
        if(action==='outside'){after.focus()}
        if(action==='outside-blur'){after.focus();after.blur()}
        if(action==='grow')host.style.width=wide+'px'
        if(action==='destroy')destroyBinding()
      },{once:true})
    },
    read:()=>({page:binding.page(),changes:[...changes],focus:name(active()),target:name(target),targetConnected:target.isConnected,targetRects:target.getClientRects().length,listRects:list.getClientRects().length,rootWidth:root.getBoundingClientRect().width,reactions,observed:observed.size,
      status:root.querySelector('[role=status]')?.textContent??null,hash:location.hash,events:[...events]}),
    destroy:()=>{
      observer?.disconnect()
      for(const tree of trees){tree.removeEventListener('focusin',record,true);tree.removeEventListener('focusout',record,true)}
      destroyBinding();before.remove();outer.remove();after.remove()
      if(scenario.noObserver||scenario.instrumentObserver)window.ResizeObserver=originalObserver
      delete window.paginationResizeAudit
    }
  }
}
