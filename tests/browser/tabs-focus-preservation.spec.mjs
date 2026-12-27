import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/tabs-focus-preservation.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const scenario of ['keyboard','panel-hidden']){
    for(const handoff of ['none','local','outer']){
      test(`native tabs preserve ${handoff==='none'?'ordinary tab focus':handoff+' application focus'} during ${scenario} in ${mode}`,async({page})=>{
        await page.evaluate(async({mode,scenario,handoff})=>{
          const {mountTabs}=await import('/dist/tabs-binding.js')
          // A synchronous application reaction to a panel becoming hidden.
          if(!customElements.get('audit-tab-panel')){
            customElements.define('audit-tab-panel',class extends HTMLElement{
              static observedAttributes=['hidden']
              attributeChangedCallback(name,oldValue,newValue){
                if(newValue!==null&&this.onHide)this.onHide()
              }
            })
          }
          const outer=document.createElement('section'),outside=document.createElement('button')
          outside.textContent='External action';document.body.append(outer,outside)
          let scope=outer
          if(mode!=='document'){
            const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
            shadow.append(inner);scope=inner.attachShadow({mode})
          }
          const local=document.createElement('button'),root=document.createElement('div'),tablist=document.createElement('div')
          local.textContent='Local action';root.append(tablist);scope.append(root,local)
          const entries=['a','b','c'].map(value=>{
            const tab=document.createElement('button'),panel=document.createElement('audit-tab-panel')
            tab.id='audit-tab-'+value;tab.textContent='Tab '+value;panel.id='audit-panel-'+value
            tablist.append(tab);root.append(panel);return {value,tab,panel}
          })
          entries[1].tab.disabled=true
          const input=document.createElement('input');entries[0].panel.append(input)
          const changes=[];let reactions=0
          const target=handoff==='local'?local:outside
          const tabs=mountTabs(root,tablist,entries,{value:'a',onChange(value){
            changes.push(value)
            if(handoff!=='none'&&scenario==='keyboard')target.focus()
          }})
          const ownRoot=root.getRootNode()
          const initial=scenario==='panel-hidden'?input:entries[0].tab
          initial.focus()
          if(ownRoot.activeElement!==initial)throw Error('Initial focus was not established')
          if(scenario==='panel-hidden'&&handoff!=='none'){
            entries[0].panel.onHide=()=>{reactions++;target.focus()}
          }
          window.tabsFocusAudit={
            hide:()=>tabs.setValue('c'),
            result:()=>({
              focus:document.activeElement===outside?'outer':ownRoot.activeElement===local?'local':ownRoot.activeElement===entries[2].tab?'tab':'other',
              selection:tabs.value,changes,
              tabStops:entries.filter(entry=>entry.tab.tabIndex===0).map(entry=>entry.value),
              selected:entries.filter(entry=>entry.tab.getAttribute('aria-selected')==='true').map(entry=>entry.value),
              visible:entries.filter(entry=>!entry.panel.hidden&&!entry.panel.inert).map(entry=>entry.value),
              reactions,
            }),
            destroy:()=>{tabs.destroy();outer.remove();outside.remove();delete window.tabsFocusAudit},
          }
        },{mode,scenario,handoff})
        try{
          if(scenario==='panel-hidden')await page.evaluate(()=>window.tabsFocusAudit.hide())
          else await page.keyboard.press('ArrowRight')
          expect(await page.evaluate(()=>window.tabsFocusAudit.result())).toEqual({
            focus:handoff==='none'?'tab':handoff,
            selection:'c',changes:scenario==='keyboard'?['c']:[],
            tabStops:['c'],selected:['c'],visible:['c'],
            reactions:scenario==='panel-hidden'&&handoff!=='none'?1:0,
          })
        }finally{await page.evaluate(()=>window.tabsFocusAudit?.destroy())}
      })
    }
  }
}

async function installReentrant({mode,action,reaction,attribute,redirect,animated}){
  const {mountTabs}=await import('/dist/tabs-binding.js')
  if(!customElements.get('selection-audit-panel')){
    customElements.define('selection-audit-panel',class extends HTMLElement{
      static observedAttributes=['hidden','inert','data-animating']
      attributeChangedCallback(name,oldValue,newValue){
        if(newValue!==null&&oldValue===null)this.react?.(name)
        if(name==='data-animating'&&oldValue!==null&&newValue===null)this.onAnimationEnd?.()
      }
    })
  }
  const outer=document.createElement('section'),outside=document.createElement('input')
  outside.id='external-focus'
  document.body.append(outer,outside)
  let scope=outer
  if(mode!=='document'){
    const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
    shadow.append(inner);scope=inner.attachShadow({mode})
    for(const style of document.head.querySelectorAll('style'))scope.append(style.cloneNode(true))
  }
  const root=document.createElement('div'),tablist=document.createElement('div')
  root.className='tabs-root'
  root.style.setProperty('--palm-tabs-motion-duration','10s')
  root.style.setProperty('--palm-tabs-content-distance','6px')
  tablist.className='palm-ui-tabs';tablist.dataset.variant='pill'
  root.append(tablist);scope.append(root)
  const indicator=document.createElement('span');indicator.className='palm-ui-tabs__indicator';tablist.append(indicator)
  const entries=['a','b','c'].map(value=>{
    const tab=document.createElement('button'),panel=document.createElement('selection-audit-panel')
    const content=document.createElement('div'),input=document.createElement('input'),button=document.createElement('button')
    tab.id='reentrant-tab-'+value;tab.textContent='Tab '+value;tab.className='palm-ui-tab'
    panel.id='reentrant-panel-'+value;panel.className='palm-ui-tabpanel'
    content.className='palm-ui-tabs__content';input.id='reentrant-input-'+value;button.textContent='Panel action '+value
    content.append(input,button);panel.append(content);tablist.append(tab);root.append(panel)
    return {value,tab,panel,content,input,button}
  })
  const changes=[],notifications=[],actions=[]
  let reactions=0
  for(const entry of entries)entry.button.addEventListener('click',()=>actions.push(entry.value))
  const ownRoot=root.getRootNode()
  const readFocus=()=>{
    if(document.activeElement===outside)return 'outside'
    const active=ownRoot.activeElement
    if(active===document.body)return 'body'
    for(const entry of entries){
      if(active===entry.tab)return 'tab:'+entry.value
      if(active===entry.panel)return 'panel:'+entry.value
      if(active===entry.input)return 'input:'+entry.value
      if(active===entry.button)return 'button:'+entry.value
    }
    return 'other'
  }
  const presentation=()=>({
    selection:tabs.value,selected:entries.filter(e=>e.tab.getAttribute('aria-selected')==='true').map(e=>e.value),
    tabStops:entries.filter(e=>e.tab.tabIndex===0).map(e=>e.value),
    visible:entries.filter(e=>!e.panel.hidden).map(e=>e.value),
    interactive:entries.filter(e=>!e.panel.inert).map(e=>e.value),
  })
  const options={value:'a',animateContent:animated,onChange(value){
    changes.push(value);notifications.push(presentation())
  }}
  let tabs=mountTabs(root,tablist,entries,options)
  if(reaction!=='none'){
    entries[0].panel.react=name=>{
      if(name!==attribute)return
      entries[0].panel.react=undefined
      reactions++
      if(redirect)outside.focus()
      if(reaction==='reselect')tabs.setValue('a')
      else if(reaction==='third')tabs.setValue('c')
      else if(reaction==='third-click')entries[2].tab.click()
      else if(reaction==='clear')tabs.setValue(null)
      else if(reaction==='refresh'){entries[1].tab.disabled=true;tabs.refresh()}
      else if(reaction==='remount'){
        tabs.destroy()
        tabs=mountTabs(root,tablist,entries,{...options,value:'c'})
      }
    }
  }
  if(action==='setter')entries[0].input.focus()
  else entries[0].tab.focus()
  window.tabsSelectionAudit={
    result:()=>({...presentation(),focus:readFocus(),reactions,changes:[...changes],notifications:[...notifications],actions:[...actions],
      animating:entries.filter(e=>e.panel.hasAttribute('data-animating')).map(e=>e.value),
      animations:entries.filter(e=>e.content.getAnimations().some(a=>a.id==='palm-ui-tabs-content')).map(e=>e.value)}),
    select:()=>tabs.setValue('b'),
    selectDuringAnimation:()=>{
      entries[1].panel.onAnimationEnd=()=>{
        entries[1].panel.onAnimationEnd=undefined;reactions++;tabs.setValue('a')
      }
      tabs.setValue('c')
    },
    finishAnimation:()=>{
      for(const entry of entries)for(const animation of entry.content.getAnimations()){
        if(animation.id==='palm-ui-tabs-content')animation.finish()
      }
    },
    clickPoint:()=>{const r=entries[1].tab.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}},
    focusTab:key=>entries.find(e=>e.value===key).tab.focus(),
    focusButton:key=>entries.find(e=>e.value===key).button.focus(),
    destroy:()=>{tabs.destroy();outer.remove();outside.remove();delete window.tabsSelectionAudit},
  }
}
function expectedPresentation(value){
  const selected=value===null?[]:[value]
  return {selection:value,selected,tabStops:[value??'a'],visible:selected,interactive:selected}
}
for(const mode of ['document','open','closed']){
  for(const [action,reaction,attribute,redirect] of [
    ['click','reselect','hidden',false],
    ['keyboard','reselect','hidden',false],
    ['setter','reselect','hidden',false],
    ['setter','reselect','inert',false],
    ['setter','reselect','hidden',true],
    ['click','third','hidden',false],
    ['click','third-click','hidden',false],
    ['setter','clear','hidden',false],
    ['keyboard','none','hidden',false],
    ['click','none','hidden',false],
  ]){
    test(`native Tabs commit latest selection: ${action} ${reaction} via ${attribute} redirect=${redirect} in ${mode}`,async({page})=>{
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      await page.evaluate(installReentrant,{mode,action,reaction,attribute,redirect,animated:false})
      const read=()=>page.evaluate(()=>window.tabsSelectionAudit.result())
      const initial=action==='setter'?'input:a':'tab:a'
      const value=reaction==='reselect'?'a':reaction.startsWith('third')?'c':reaction==='clear'?null:'b'
      const changes=reaction==='third-click'?['c']:reaction==='none'&&action!=='setter'?['b']:[]
      try{
        expect(await read()).toMatchObject({...expectedPresentation('a'),focus:initial,changes:[],reactions:0})
        if(action==='setter')await page.evaluate(()=>window.tabsSelectionAudit.select())
        else if(action==='keyboard')await page.keyboard.press('ArrowRight')
        else{
          const {x,y}=await page.evaluate(()=>window.tabsSelectionAudit.clickPoint())
          await page.mouse.click(x,y)
        }
        expect(await read()).toMatchObject({...expectedPresentation(value),changes,
          notifications:changes.map(expectedPresentation),reactions:reaction==='none'?0:1,animating:[],animations:[]})
        if(redirect)expect((await read()).focus).toBe('outside')
        else if(action==='setter'&&reaction==='reselect')expect((await read()).focus).toBe('input:a')
        else if(action==='setter'&&value===null)expect((await read()).focus).toBe('tab:a')
        if(value!==null){
          await page.evaluate(key=>window.tabsSelectionAudit.focusTab(key),value)
          await page.keyboard.press('Tab')
          expect((await read()).focus).toBe('panel:'+value)
          await page.keyboard.press('Tab')
          expect((await read()).focus).toBe('input:'+value)
          await page.evaluate(key=>window.tabsSelectionAudit.focusButton(key),value)
          expect((await read()).focus).toBe('button:'+value)
          await page.keyboard.press('Enter')
          expect((await read()).actions).toEqual([value])
          const inactive=value==='a'?'b':'a'
          await page.evaluate(key=>window.tabsSelectionAudit.focusButton(key),inactive)
          expect((await read()).focus).toBe('button:'+value)
        }
        expect(errors).toEqual([])
      }finally{await page.evaluate(()=>window.tabsSelectionAudit?.destroy())}
    })
  }
}

for(const mode of ['document','open','closed']){
  test(`native Tabs retires a stale refresh when a selected tab becomes disabled in ${mode}`,async({page})=>{
    await page.evaluate(installReentrant,{mode,action:'setter',reaction:'refresh',attribute:'hidden',animated:false})
    try{
      await page.evaluate(()=>window.tabsSelectionAudit.select())
      expect(await page.evaluate(()=>window.tabsSelectionAudit.result())).toMatchObject({
        ...expectedPresentation('b'),tabStops:['a'],focus:'tab:a',changes:[],notifications:[],reactions:1
      })
    }finally{await page.evaluate(()=>window.tabsSelectionAudit?.destroy())}
  })
  test(`native Tabs does not mutate a replacement binding after destroy in ${mode}`,async({page})=>{
    await page.evaluate(installReentrant,{mode,action:'setter',reaction:'remount',attribute:'hidden',animated:false})
    try{
      await page.evaluate(()=>window.tabsSelectionAudit.select())
      expect(await page.evaluate(()=>window.tabsSelectionAudit.result())).toMatchObject({
        ...expectedPresentation('c'),changes:[],notifications:[],reactions:1
      })
    }finally{await page.evaluate(()=>window.tabsSelectionAudit?.destroy())}
  })
  test(`native Tabs releases the winning animation marker after nested cancellation in ${mode}`,async({page})=>{
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(installReentrant,{mode,action:'setter',reaction:'none',attribute:'hidden',animated:true})
    const read=()=>page.evaluate(()=>window.tabsSelectionAudit.result())
    try{
      await page.evaluate(()=>window.tabsSelectionAudit.select())
      expect(await read()).toMatchObject({...expectedPresentation('b'),animating:['b'],animations:['b'],changes:[]})
      await page.evaluate(()=>window.tabsSelectionAudit.selectDuringAnimation())
      expect(await read()).toMatchObject({...expectedPresentation('a'),animating:['a'],animations:['a'],changes:[],reactions:1})
      await page.evaluate(()=>window.tabsSelectionAudit.finishAnimation())
      await expect.poll(read).toMatchObject({...expectedPresentation('a'),animating:[],animations:[],changes:[],reactions:1})
    }finally{await page.evaluate(()=>window.tabsSelectionAudit?.destroy())}
  })
}

for(const mode of ['document','open','closed']){
  test(`native tabs resolve both panel associations before and after keyboard selection in ${mode}`,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.evaluate(async mode=>{
      const {mountTabs}=await import('/dist/tabs-binding.js')
      const outer=document.createElement('section')
      document.body.append(outer)
      let scope=outer
      if(mode!=='document'){
        const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const root=document.createElement('div'),tablist=document.createElement('div')
      root.append(tablist);scope.append(root)
      const entries=['a','b'].map(value=>{
        const tab=document.createElement('button'),panel=document.createElement('div')
        tab.id='association-tab-'+value;tab.textContent='Tab '+value
        panel.id='association-panel-'+value;panel.textContent='Panel '+value
        tablist.append(tab);root.append(panel);return {value,tab,panel}
      })
      const changes=[]
      const tabs=mountTabs(root,tablist,entries,{value:'a',onChange:value=>changes.push(value)})
      const ownRoot=root.getRootNode()
      entries[0].tab.focus()
      window.tabsAssociationAudit={
        read:()=>({
          selection:tabs.value,changes:[...changes],
          focus:entries.find(entry=>entry.tab===ownRoot.activeElement)?.value,
          associations:entries.map(({value,tab,panel})=>({
            value,
            tabControlsPanel:ownRoot.getElementById(tab.getAttribute('aria-controls')??'')===panel,
            panelLabelledByTab:ownRoot.getElementById(panel.getAttribute('aria-labelledby')??'')===tab,
            selected:tab.getAttribute('aria-selected'),
            tabIndex:tab.tabIndex,hidden:panel.hidden,inert:panel.inert,
          })),
        }),
        destroy:()=>{tabs.destroy();outer.remove();delete window.tabsAssociationAudit},
      }
    },mode)
    const state=selected=>['a','b'].map(value=>({
      value,tabControlsPanel:true,panelLabelledByTab:true,
      selected:String(value===selected),tabIndex:value===selected?0:-1,
      hidden:value!==selected,inert:value!==selected,
    }))
    try{
      expect(await page.evaluate(()=>window.tabsAssociationAudit.read())).toEqual({
        selection:'a',changes:[],focus:'a',associations:state('a'),
      })
      await page.keyboard.press('ArrowRight')
      expect(await page.evaluate(()=>window.tabsAssociationAudit.read())).toEqual({
        selection:'b',changes:['b'],focus:'b',associations:state('b'),
      })
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.tabsAssociationAudit?.destroy())}
  })
}
