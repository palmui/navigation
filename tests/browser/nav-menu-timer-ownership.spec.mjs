import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

const scenarios=[
  'disabled','hidden','inert','removed','panel-removed','content-removed',
  'detached','close-focused','normal-open','normal-close','external-open','mode-change','destroy'
]
for(const mode of ['document','open','closed'])for(const scenario of scenarios){
  test('native menu delayed pointer intent in '+mode+' ('+scenario+')',async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const time=new Date('2026-01-01T00:00:00.000Z')
    await page.clock.install({time})
    await page.clock.pauseAt(new Date(time.getTime()+10000))
    await page.evaluate(async({mode,scenario})=>{
      const {mountNavMenu}=await import('/dist/index.js')
      const outer=document.createElement('section')
      document.body.append(outer)
      let scope=outer
      if(mode!=='document'){
        const enclosing=outer.attachShadow({mode}),inner=document.createElement('section')
        enclosing.append(inner)
        scope=inner.attachShadow({mode})
      }
      const style=document.createElement('style')
      style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important}'
      const root=document.createElement('nav'),outside=document.createElement('button')
      scope.append(style,root)
      outside.textContent='Outside'
      document.body.append(outside)
      const entries=['products','docs','other'].map(value=>{
        const trigger=document.createElement('button'),panel=document.createElement('div')
        const content=document.createElement('div'),action=document.createElement('button')
        trigger.id=value;trigger.textContent=value;panel.id=value+'-panel'
        action.textContent=value+' action';action.dataset.navValue=value+'-action'
        content.append(action);panel.append(content);root.append(trigger,panel)
        return {value,trigger,panel,content,action}
      })
      const [products,docs,other]=entries,updates=[]
      const closing=['close-focused','normal-close'].includes(scenario)
      const menu=mountNavMenu(root,entries,{
        value:'other',delayDuration:1000,skipDelayDuration:0,closeDelay:1000,
        onOpenChange:value=>updates.push(value)
      })
      if(closing)menu.setOpen('products')
      products.trigger.focus()
      if(root.getRootNode().activeElement!==products.trigger)throw Error('Initial focus was not established')
      const pointer=(el,type)=>el.dispatchEvent(new PointerEvent(type,{pointerType:'mouse',relatedTarget:outside}))
      window.nativeTimerAudit={
        schedule:()=>pointer(closing?products.trigger:docs.trigger,closing?'pointerleave':'pointerenter'),
        supersede(){
          if(scenario==='disabled')docs.trigger.disabled=true
          if(scenario==='hidden')docs.trigger.hidden=true
          if(scenario==='inert')docs.trigger.inert=true
          if(scenario==='removed')docs.trigger.remove()
          if(scenario==='panel-removed')docs.panel.remove()
          if(scenario==='content-removed')docs.content.remove()
          if(scenario==='detached')root.remove()
          if(scenario==='close-focused'){
            products.action.focus({preventScroll:true})
            if(root.getRootNode().activeElement!==products.action)throw Error('Panel focus was not established')
          }
          if(scenario==='external-open')menu.setOpen('other')
          if(scenario==='mode-change')menu.setMode('inline')
          if(scenario==='destroy')menu.destroy()
        },
        read:()=>({
          open:menu.open,updates:[...updates],
          expanded:entries.map(entry=>entry.trigger.getAttribute('aria-expanded')),
          hidden:entries.map(entry=>entry.panel.hidden),
          active:entries.filter(entry=>entry.trigger.hasAttribute('data-active')).map(entry=>entry.value),
          focused:products.panel.contains(root.getRootNode().activeElement??null)
        }),
        fresh(){other.trigger.focus({preventScroll:true});pointer(other.trigger,'pointerenter')},
        destroy(){menu.destroy();outer.remove();outside.remove();delete window.nativeTimerAudit}
      }
    },{mode,scenario})
    const read=()=>page.evaluate(()=>window.nativeTimerAudit.read())
    try{
      await page.clock.runFor(50)
      await page.evaluate(()=>window.nativeTimerAudit.schedule())
      await page.clock.runFor(20)
      const closing=['close-focused','normal-close'].includes(scenario)
      const before=await read()
      expect(before.open).toBe(closing?'products':null)
      expect(before.updates).toEqual([])
      await page.evaluate(()=>window.nativeTimerAudit.supersede())
      await page.clock.runFor(1100)
      const open=({ 'normal-open':'docs','close-focused':'products','external-open':'other' })[scenario]??null
      const updates=scenario==='normal-open'?['docs']:scenario==='normal-close'?[null]:[]
      const result=await read()
      expect(result.open).toBe(open)
      expect(result.updates).toEqual(updates)
      expect(result.focused).toBe(scenario==='close-focused')
      if(!['destroy','detached','mode-change'].includes(scenario)){
        expect(result.expanded).toEqual(['products','docs','other'].map(value=>String(value===open)))
        expect(result.hidden).toEqual(['products','docs','other'].map(value=>value!==open))
        // An external open still preserves the hovered target's indicator.
        expect(result.active).toEqual([scenario==='external-open'?'docs':open??'other'])
        // A newly queued intent remains usable after a discarded old one.
        await page.evaluate(()=>window.nativeTimerAudit.fresh())
        await page.clock.runFor(1100)
        const after=await read()
        expect(after.open).toBe('other')
        expect(after.updates).toEqual([...updates,...(open==='other'?[]:['other'])])
      }
      expect(errors).toEqual([])
    }finally{
      await page.evaluate(()=>window.nativeTimerAudit?.destroy())
      await page.clock.resume()
    }
  })
}
