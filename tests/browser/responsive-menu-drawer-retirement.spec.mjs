import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

const scenarios=['open-destroy','open-remount','close-destroy','close-remount',
  'breakpoint-retire-destroy','breakpoint-retire-remount','breakpoint-retire-remount-mobile','breakpoint-normal']
for(const mode of ['document','open','closed'])for(const scenario of scenarios){
  test('responsive drawer retires stale publication in '+mode+' ('+scenario+')',async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.evaluate(async({mode,scenario})=>{
      const {mountResponsiveNavMenu}=await import('/dist/index.js')
      const outer=document.createElement('section')
      document.body.append(outer)
      let scope=outer
      if(mode!=='document'){
        const enclosing=outer.attachShadow({mode}),inner=document.createElement('section')
        enclosing.append(inner);scope=inner.attachShadow({mode})
      }
      const style=document.createElement('style')
      style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important} dialog{position:fixed}'
      scope.append(style)
      const root=document.createElement('nav')
      root.style.width='400px';root.setAttribute('data-native-mobile','original');scope.append(root)
      const desktopHost=document.createElement('div'),inlineHost=document.createElement('div')
      const content=document.createElement('div'),toggle=document.createElement('button')
      const sibling=document.createElement('span'),trigger=document.createElement('button'),field=document.createElement('input')
      const dialog=document.createElement('dialog'),panel=document.createElement('div'),host=document.createElement('div')
      inlineHost.id='mobile';toggle.textContent='Menu';toggle.setAttribute('aria-label','Original label');toggle.hidden=true
      trigger.id='entry';trigger.textContent='Entry';field.value='preserved'
      dialog.id='drawer';panel.className='palm-ui-dialog__panel';panel.append(host);dialog.append(panel)
      content.append(trigger,field);desktopHost.append(content,sibling);root.append(desktopHost,toggle,inlineHost,dialog)
      const originalStyles=[document.documentElement.style.cssText,document.body.style.cssText]
      document.documentElement.style.setProperty('overflow-x','auto','important')
      document.body.style.setProperty('overflow-y','scroll')
      document.body.style.setProperty('padding-right','7px')
      const scroll=()=>[document.documentElement.style.cssText,document.body.style.cssText]
      const initialScroll=scroll(),changes=[],newChanges=[]
      let reactions=0,newBinding,snapshot,armed=false
      const elements={root,desktopHost,content,toggle,inlineHost,drawer:{dialog,panel,host}},entries=[{value:'entry',trigger}]
      const state=()=>({
        parent:content.parentNode===desktopHost?'desktop':content.parentNode===host?'drawer':content.parentNode===inlineHost?'inline':'other',
        order:content.nextSibling===sibling,rootMobile:root.getAttribute('data-native-mobile'),
        rootInline:root.getAttribute('data-native-inline'),rootDataMobile:root.getAttribute('data-mobile'),
        desktopHidden:desktopHost.hidden,inlineHidden:inlineHost.hidden,toggleHidden:toggle.hidden,
        toggleLabel:toggle.getAttribute('aria-label'),toggleExpanded:toggle.getAttribute('aria-expanded'),
        contentAttr:content.getAttribute('data-native-nav-content'),
        same:content.firstChild===trigger&&content.lastChild===field,field:field.value,
        open:dialog.open,modal:dialog.matches(':modal'),scroll:scroll()
      })
      function retire(){
        if(!armed)return
        armed=false;reactions++
        menu.destroy()
        if(scenario.includes('remount'))newBinding=mountResponsiveNavMenu(elements,entries,{
          mobileMode:'inline',mobileBreakpoint:scenario.endsWith('mobile')?2000:0,defaultMobileOpen:scenario.endsWith('mobile'),
          openLabel:'New label',onValueChange:value=>newChanges.push(value)
        })
        snapshot=state()
      }
      const menu=mountResponsiveNavMenu(elements,entries,{
        mobileMode:'drawer',
        onMobileOpenChange(value){
          changes.push(value)
          if(armed&&((scenario.startsWith('open')&&value)||(scenario.startsWith('close')&&!value)))retire()
        },
        onValueChange:value=>changes.push(value)
      })
      window.drawerAudit={
        initial:()=>({mobile:menu.mobile,mobileOpen:menu.mobileOpen,state:state(),initialScroll}),
        start(){
          toggle.focus();menu.setMobileOpen(true)
          if(!dialog.open||!dialog.matches(':modal')||document.body.style.overflowY!=='hidden')throw Error('Drawer failed to open and lock')
          if(root.getRootNode().activeElement!==trigger)throw Error('Initial drawer focus wrong')
        },
        transition(){
          armed=true
          if(scenario.startsWith('open')||scenario.startsWith('close'))toggle.click()
          else {
            if(scenario.startsWith('breakpoint-retire'))toggle.addEventListener('focus',retire,{once:true})
            root.style.width='900px';menu.refresh()
          }
        },
        read:()=>({state:state(),snapshot,changes:[...changes],newChanges:[...newChanges],reactions,
          mobile:menu.mobile,mobileOpen:menu.mobileOpen,newMobile:newBinding?.mobile??null,initialScroll}),
        interact(){trigger.click()},
        destroy(){
          armed=false;toggle.removeEventListener('focus',retire)
          try{newBinding?.destroy();menu.destroy()}
          finally{outer.remove();document.documentElement.style.cssText=originalStyles[0];document.body.style.cssText=originalStyles[1];delete window.drawerAudit}
        }
      }
    },{mode,scenario})
    const read=()=>page.evaluate(()=>window.drawerAudit.read())
    try{
      const initial=await page.evaluate(()=>window.drawerAudit.initial())
      expect(initial.mobile).toBe(true)
      expect(initial.mobileOpen).toBe(false)
      expect(initial.state.parent).toBe('drawer')
      expect(initial.state.open).toBe(false)
      if(!scenario.startsWith('open'))await page.evaluate(()=>window.drawerAudit.start())
      await page.evaluate(()=>window.drawerAudit.transition())
      // Actual dialog closure and restoration, not merely a model value.
      await expect.poll(async()=>(await read()).state.modal).toBe(false)
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      const result=await read()
      const newMobile=scenario.endsWith('mobile')
      expect(result.state).toMatchObject({
        parent:newMobile?'inline':'desktop',order:!newMobile,same:true,field:'preserved',open:false,modal:false,scroll:initial.initialScroll
      })
      if(scenario==='breakpoint-normal'){
        expect(result).toMatchObject({mobile:false,mobileOpen:false,changes:[],reactions:0})
        expect(result.state).toMatchObject({desktopHidden:false,inlineHidden:true,toggleHidden:true,toggleExpanded:'false'})
      }else{
        const remount=scenario.includes('remount')
        const expected={
          parent:newMobile?'inline':'desktop',order:!newMobile,rootMobile:newMobile?'':remount?null:'original',
          rootInline:newMobile?'':null,rootDataMobile:newMobile?'':null,
          desktopHidden:newMobile,inlineHidden:remount&&!newMobile,toggleHidden:!newMobile,
          toggleLabel:newMobile?'Close menu':remount?'New label':'Original label',toggleExpanded:newMobile?'true':remount?'false':null,
          contentAttr:remount?'':null,same:true,field:'preserved',open:false,modal:false,scroll:initial.initialScroll
        }
        expect(result.state).toEqual(expected)
        expect(result.snapshot).toEqual(expected)
        expect(result.reactions).toBe(1)
        expect(result.newMobile).toBe(remount?newMobile:null)
        expect(result.changes).toEqual(scenario.startsWith('open')?[true]:scenario.startsWith('close')?[false]:[])
        await page.evaluate(()=>window.drawerAudit.interact())
        const after=await read()
        expect(after.changes).toEqual(result.changes)
        expect(after.newChanges).toEqual(remount?['entry']:[])
      }
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.drawerAudit?.destroy())}
  })
}
