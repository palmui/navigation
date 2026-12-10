import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed'])for(const direction of ['to-mobile','to-desktop'])for(const action of ['destroy','remount']){
  test('responsive breakpoint retires old '+action+' binding in '+mode+' ('+direction+')',async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.evaluate(async({mode,direction,action})=>{
      const {mountResponsiveNavMenu}=await import('/dist/index.js')
      if(!customElements.get('audit-retire-content')){
        customElements.define('audit-retire-content',class extends HTMLElement{
          connectedCallback(){this.onMove?.()}
        })
      }
      const outer=document.createElement('section')
      document.body.append(outer)
      let scope=outer
      if(mode!=='document'){
        const enclosing=outer.attachShadow({mode}),inner=document.createElement('section')
        enclosing.append(inner);scope=inner.attachShadow({mode})
      }
      const style=document.createElement('style')
      style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important} audit-retire-content{display:block}'
      const root=document.createElement('nav')
      root.style.width=direction==='to-mobile'?'900px':'400px'
      root.setAttribute('data-native-mobile','original')
      scope.append(style,root)
      const desktopHost=document.createElement('div'),inlineHost=document.createElement('div')
      const content=document.createElement('audit-retire-content'),toggle=document.createElement('button')
      const sibling=document.createElement('span'),trigger=document.createElement('button'),field=document.createElement('input')
      inlineHost.id='mobile';toggle.textContent='Menu';toggle.setAttribute('aria-label','Original label');toggle.hidden=true
      trigger.id='entry';trigger.textContent='Entry';field.value='preserved'
      content.append(trigger,field);desktopHost.append(content,sibling);root.append(desktopHost,toggle,inlineHost)
      const changes=[],newChanges=[]
      let reactions=0,newBinding,snapshot
      const elements={root,desktopHost,content,toggle,inlineHost},entries=[{value:'entry',trigger}]
      const menu=mountResponsiveNavMenu(elements,entries,{
        mobileMode:'inline',defaultMobileOpen:true,
        onMobileOpenChange:value=>changes.push(value),onValueChange:value=>changes.push(value),
      })
      const state=()=>({
        parent:content.parentNode===desktopHost?'desktop':content.parentNode===inlineHost?'inline':'other',
        order:content.nextSibling===sibling,
        rootMobile:root.getAttribute('data-native-mobile'),rootInline:root.getAttribute('data-native-inline'),
        rootDataMobile:root.getAttribute('data-mobile'),desktopHidden:desktopHost.hidden,inlineHidden:inlineHost.hidden,
        toggleHidden:toggle.hidden,toggleLabel:toggle.getAttribute('aria-label'),toggleExpanded:toggle.getAttribute('aria-expanded'),
        contentAttr:content.getAttribute('data-native-nav-content'),
        same:content.firstChild===trigger&&content.lastChild===field,field:field.value
      })
      content.onMove=()=>{
        reactions++
        content.onMove=undefined
        menu.destroy()
        if(action==='remount')newBinding=mountResponsiveNavMenu(elements,entries,{
          mobileMode:'inline',mobileBreakpoint:0,openLabel:'New label',onValueChange:value=>newChanges.push(value)
        })
        snapshot=state()
      }
      window.breakpointRetirement={
        initial:()=>({mobile:menu.mobile,mobileOpen:menu.mobileOpen,state:state()}),
        transition(){root.style.width=direction==='to-mobile'?'400px':'900px';menu.refresh()},
        read:()=>({state:state(),snapshot,changes:[...changes],newChanges:[...newChanges],reactions,newMobile:newBinding?.mobile??null}),
        interact(){trigger.click()},
        destroy(){content.onMove=undefined;newBinding?.destroy();menu.destroy();outer.remove();delete window.breakpointRetirement}
      }
    },{mode,direction,action})
    try{
      const initial=await page.evaluate(()=>window.breakpointRetirement.initial())
      expect(initial.mobile).toBe(direction==='to-desktop')
      expect(initial.mobileOpen).toBe(initial.mobile)
      expect(initial.state.parent).toBe(initial.mobile?'inline':'desktop')
      expect(initial.state.field).toBe('preserved')
      await page.evaluate(()=>window.breakpointRetirement.transition())
      const read=()=>page.evaluate(()=>window.breakpointRetirement.read())
      const result=await read()
      const remount=action==='remount'
      // The old refresh must neither overwrite restored caller attributes
      // nor touch the replacement's already initialized presentation.
      const state={
        parent:'desktop',order:true,rootMobile:remount?null:'original',rootInline:null,rootDataMobile:null,
        desktopHidden:false,inlineHidden:remount,toggleHidden:true,
        toggleLabel:remount?'New label':'Original label',toggleExpanded:remount?'false':null,
        contentAttr:remount?'':null,same:true,field:'preserved',
      }
      const expected={state,snapshot:state,changes:[],newChanges:[],reactions:1,newMobile:remount?false:null}
      expect(result).toEqual(expected)
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      expect(await read()).toEqual(expected)
      await page.evaluate(()=>window.breakpointRetirement.interact())
      expect(await read()).toEqual({...expected,newChanges:remount?['entry']:[]})
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.breakpointRetirement?.destroy())}
  })
}
