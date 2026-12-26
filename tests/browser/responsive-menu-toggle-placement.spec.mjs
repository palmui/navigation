import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/tests/browser/responsive-menu-toggle-placement.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

async function setup(page,tree,mode,width,placement){
  await page.evaluate(async({tree,mode,width,placement})=>{
    const {mountResponsiveNavMenu}=await import('/dist/index.js')
    const outer=document.createElement('section')
    document.body.append(outer)
    let scope=outer
    if(tree!=='document'){
      const shadow=outer.attachShadow({mode:tree}),inner=document.createElement('section')
      shadow.append(inner);scope=inner.attachShadow({mode:tree})
      for(const style of document.head.querySelectorAll('style'))scope.append(style.cloneNode(true))
    }
    const before=document.createElement('button'),after=document.createElement('button'),root=document.createElement('nav')
    before.id='before';before.textContent='Before';after.id='after';after.textContent='After'
    root.className='palm-ui-nav-menu';root.style.width=width+'px';root.setAttribute('data-mobile','caller')
    root.innerHTML=`
      <div id="desktop" data-native-nav-host>
        <div id="content">
          <button id="entry" class="palm-ui-nav-menu__trigger">Products</button>
          <input id="field" aria-label="Filter">
        </div><span id="sibling"></span>
      </div>
      <button id="toggle" type="submit" class="palm-ui-nav-menu__toggle" aria-label="Caller menu" hidden>Menu</button>
      <div id="inline" class="palm-ui-nav-mobile-inline" hidden></div>
      ${mode==='drawer'?'<dialog id="drawer" class="palm-ui-dialog palm-ui-dialog--drawer palm-ui-nav-mobile-drawer" data-side="left"><div class="palm-ui-dialog__panel"><div class="palm-ui-dialog__body"></div></div></dialog>':''}`
    scope.append(before,root,after)
    const get=id=>root.querySelector('#'+id)
    const desktopHost=get('desktop'),content=get('content'),toggle=get('toggle'),inlineHost=get('inline')
    const trigger=get('entry'),field=get('field'),sibling=get('sibling'),dialog=get('drawer')
    const drawer=dialog?{dialog,panel:dialog.firstElementChild,host:dialog.firstElementChild.firstElementChild}:undefined
    const wrapper=document.createElement('div')
    if(placement==='desktop-child')desktopHost.append(toggle)
    if(placement==='desktop-descendant'){desktopHost.append(wrapper);wrapper.append(toggle)}
    if(placement==='outside-wrapper'){root.insertBefore(wrapper,toggle);wrapper.append(toggle)}
    field.value='User input'
    const elements={root,desktopHost,content,toggle,inlineHost,...(drawer?{drawer}:{})}
    const entries=[{value:'entry',trigger}]
    const changes=[],selections=[]
    const options={mobileMode:mode,onMobileOpenChange:value=>changes.push(value),onSelect:value=>selections.push(value)}
    const active=()=>root.getRootNode().activeElement
    let binding
    const scroll=()=>[document.documentElement.style.cssText,document.body.style.cssText]
    const initialScroll=scroll()
    const originalToggleParent=toggle.parentNode
    before.focus()
    const state=()=>({
      mobile:binding?.mobile??null,mobileOpen:binding?.mobileOpen??null,
      width:root.getBoundingClientRect().width,focus:active()?.id,
      desktopHidden:desktopHost.hidden,inlineHidden:inlineHost.hidden,toggleHidden:toggle.hidden,
      toggleVisible:!!toggle.getClientRects().length,entryVisible:!!trigger.getClientRects().length,
      expanded:toggle.getAttribute('aria-expanded'),controls:toggle.getAttribute('aria-controls'),
      modal:dialog?.matches(':modal')??false,dialogOpen:dialog?.open??false,
      parent:content.parentNode===desktopHost?'desktop':content.parentNode===inlineHost?'inline':content.parentNode===drawer?.host?'drawer':'other',
      same:content.firstElementChild===trigger&&content.lastElementChild===field,field:field.value,changes:[...changes],selections:[...selections]
    })
    window.toggleAudit={
      attempt(){
        const beforeHTML=root.outerHTML,beforeFocus=active(),observer=new MutationObserver(()=>{})
        observer.observe(root,{subtree:true,attributes:true,childList:true})
        let error=null
        try{binding=mountResponsiveNavMenu(elements,entries,options)}
        catch(e){error={name:e.name,message:e.message}}
        const mutations=observer.takeRecords().length;observer.disconnect()
        return {error,mutations,sameMarkup:root.outerHTML===beforeHTML,sameFocus:active()===beforeFocus,
          preserved:content.parentNode===desktopHost&&content.nextElementSibling===sibling&&toggle.parentNode===originalToggleParent&&field.value==='User input',
          sameScroll:JSON.stringify(scroll())===JSON.stringify(initialScroll),state:state()}
      },
      state,focusBefore:()=>before.focus(),resize:()=>{root.style.width='400px'},
      correct(){root.insertBefore(toggle,inlineHost)},
      interactAfterRejection(){trigger.click();toggle.click();return {changes:[...changes],selections:[...selections]}},
      destroy(){
        binding?.destroy();binding=undefined
        return {parent:content.parentNode===desktopHost,order:content.nextElementSibling===sibling,field:field.value,
          hidden:toggle.hidden,type:toggle.getAttribute('type'),label:toggle.getAttribute('aria-label'),
          sameScroll:JSON.stringify(scroll())===JSON.stringify(initialScroll),dialogOpen:dialog?.open??false}
      },
      cleanup(){binding?.destroy();outer.remove();delete window.toggleAudit}
    }
  },{tree,mode,width,placement})
}

async function reachAndOpen(page,mode){
  const read=()=>page.evaluate(()=>window.toggleAudit.state())
  await page.evaluate(()=>window.toggleAudit.resize())
  await expect.poll(async()=>{const s=await read();return [s.mobile,s.width,s.toggleVisible]}).toEqual([true,400,true])
  expect(await read()).toMatchObject({
    mobile:true,mobileOpen:false,desktopHidden:true,toggleHidden:false,inlineHidden:true,entryVisible:false,
    expanded:'false',controls:mode==='inline'?'inline':'drawer',changes:[],selections:[]
  })
  await page.evaluate(()=>window.toggleAudit.focusBefore())
  await page.keyboard.press('Tab')
  expect(await read()).toMatchObject({focus:'toggle',toggleVisible:true})
  await page.keyboard.press('Enter')
  await expect.poll(async()=>{const s=await read();return [s.mobileOpen,s.entryVisible,s.dialogOpen]}).toEqual([true,true,mode==='drawer'])
  expect(await read()).toMatchObject({
    parent:mode,expanded:'true',inlineHidden:mode==='drawer',modal:mode==='drawer',
    same:true,field:'User input',changes:[true],selections:[]
  })
  expect(await page.evaluate(()=>window.toggleAudit.destroy())).toEqual({
    parent:true,order:true,field:'User input',hidden:true,type:'submit',label:'Caller menu',sameScroll:true,dialogOpen:false
  })
}

for(const tree of ['document','open','closed'])for(const mode of ['inline','drawer'])for(const width of [400,800]){
  for(const placement of ['desktop-child','desktop-descendant']){
    test(`responsive ${mode} rejects ${placement} before ownership in ${tree} at ${width}px`,async({page})=>{
      await setup(page,tree,mode,width,placement)
      try{
        const result=await page.evaluate(()=>window.toggleAudit.attempt())
        // If a regression accepts the markup, record actual native Tab reachability
        // at the measured mobile breakpoint, not just toggle.hidden.
        let observed
        if(!result.error){
          await page.evaluate(()=>window.toggleAudit.resize())
          await expect.poll(async()=> (await page.evaluate(()=>window.toggleAudit.state())).mobile).toBe(true)
          await page.evaluate(()=>window.toggleAudit.focusBefore())
          await page.keyboard.press('Tab')
          observed=await page.evaluate(()=>window.toggleAudit.state())
        }
        expect(result,JSON.stringify(observed??{})).toMatchObject({
          error:{name:'TypeError',message:'Invalid responsive navigation markup'},mutations:0,
          sameMarkup:true,sameFocus:true,preserved:true,sameScroll:true,
          state:{mobile:null,mobileOpen:null,focus:'before',changes:[],selections:[]}
        })
        expect(await page.evaluate(()=>window.toggleAudit.interactAfterRejection())).toEqual({changes:[],selections:[]})
        // Fixing the caller's markup must permit mounting immediately on the same root.
        await page.evaluate(()=>window.toggleAudit.correct())
        expect((await page.evaluate(()=>window.toggleAudit.attempt())).error).toBeNull()
        await reachAndOpen(page,mode)
      }finally{await page.evaluate(()=>window.toggleAudit?.cleanup())}
    })
  }
  for(const placement of ['sibling','outside-wrapper']){
    test(`responsive ${mode} keeps ${placement} reachable in ${tree} at ${width}px`,async({page})=>{
      await setup(page,tree,mode,width,placement)
      try{
        expect((await page.evaluate(()=>window.toggleAudit.attempt())).error).toBeNull()
        if(width===800){
          const state=await page.evaluate(()=>window.toggleAudit.state())
          expect(state).toMatchObject({mobile:false,mobileOpen:false,toggleVisible:false,entryVisible:true,parent:'desktop'})
          await page.keyboard.press('Tab')
          expect(await page.evaluate(()=>window.toggleAudit.state())).toMatchObject({focus:'entry'})
        }
        await reachAndOpen(page,mode)
      }finally{await page.evaluate(()=>window.toggleAudit?.cleanup())}
    })
  }
}
