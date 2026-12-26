import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-tab-order.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

async function mount(page,tree,mode,scenario){
  await page.evaluate(async({tree,mode,scenario})=>{
    const {mountNavMenu}=await import('/dist/menu-binding.js')
    const host=document.createElement('section')
    document.body.append(host)
    let scope=host
    if(tree!=='document'){
      const outer=host.attachShadow({mode:tree}),inner=document.createElement('section')
      outer.append(inner);scope=inner.attachShadow({mode:tree})
      for(const style of document.head.querySelectorAll('style'))scope.append(style.cloneNode(true))
    }
    const root=document.createElement('nav')
    root.className='palm-ui-nav-menu'
    root.innerHTML=`
      <button id="trigger" class="palm-ui-nav-menu__trigger">Products</button>
      <div id="panel" class="palm-ui-nav-popover">
        <div class="palm-ui-nav-content">
          <div class="palm-ui-nav-panel">
            <a id="leading" href="#leading" tabindex="-1" class="palm-ui-nav-entry">Leading link</a>
            <a id="first" href="#first" class="palm-ui-nav-entry">First link</a>
            <button id="last" class="palm-ui-nav-entry">Last action</button>
            <a id="trailing" href="#trailing" tabindex="-2" class="palm-ui-nav-entry">Trailing link</a>
          </div>
        </div>
      </div>
      <button id="next" class="palm-ui-nav-menu__trigger">Docs</button>`
    scope.append(root)
    const get=id=>root.querySelector('#'+id)
    const trigger=get('trigger'),panel=get('panel'),first=get('first'),last=get('last'),leading=get('leading'),trailing=get('trailing')
    if(scenario==='ordinary'){leading.removeAttribute('tabindex');trailing.removeAttribute('tabindex')}
    if(scenario==='all-negative'){first.tabIndex=-3;last.tabIndex=-1}
    const opens=[],selections=[]
    const menu=mountNavMenu(root,[{value:'products',trigger,panel,content:panel.firstElementChild},{value:'docs',trigger:get('next')}],{
      mode,onOpenChange:value=>opens.push(value),onSelect:value=>selections.push(value)
    })
    let key
    root.addEventListener('keydown',event=>{
      key={key:event.key,shift:event.shiftKey,trusted:event.isTrusted,prevented:event.defaultPrevented}
    })
    const focus=id=>{get(id).focus();if(root.getRootNode().activeElement!==get(id))throw Error('Focus not established: '+id)}
    window.tabOrder={
      focus,open:()=>menu.setOpen('products'),tabIndex:(id,value)=>{get(id).tabIndex=value},
      ready:()=>!panel.hidden&&getComputedStyle(panel).visibility==='visible'&&!!leading.getClientRects().length,
      state:()=>({focus:root.getRootNode().activeElement?.id,open:menu.open,hidden:panel.hidden,
        expanded:trigger.getAttribute('aria-expanded'),opens,selections,key}),
      destroy:()=>{menu.destroy();host.remove();delete window.tabOrder}
    }
    focus('trigger')
    if(scenario!=='arrow')menu.setOpen('products')
  },{tree,mode,scenario})
  if(scenario!=='arrow')await expect.poll(()=>page.evaluate(()=>window.tabOrder.ready())).toBe(true)
}

async function check(page,key,focus,open,opens=[],prevented=true){
  await page.keyboard.press(key)
  expect(await page.evaluate(()=>window.tabOrder.state())).toEqual({
    focus,open,hidden:open===null,expanded:String(open!==null),opens,selections:[],
    key:{key:key==='Shift+Tab'?'Tab':key,shift:key==='Shift+Tab',trusted:true,prevented}
  })
}

for(const tree of ['document','open','closed']){
  for(const mode of ['inline','popover']){
    test(`NavMenu ${mode} Tab skips negative leading entries in ${tree}`,async({page})=>{
      await mount(page,tree,mode,'mixed')
      await check(page,'Tab','first','products')
    })
    test(`NavMenu ${mode} Shift+Tab closes at first sequential entry in ${tree}`,async({page})=>{
      await mount(page,tree,mode,'mixed')
      await page.evaluate(()=>window.tabOrder.focus('first'))
      await check(page,'Shift+Tab','trigger',null,[null])
    })
    test(`NavMenu ${mode} Tab exits at last sequential entry in ${tree}`,async({page})=>{
      await mount(page,tree,mode,'mixed')
      await page.evaluate(()=>window.tabOrder.focus('last'))
      await check(page,'Tab','next',null,[null])
    })
    test(`NavMenu ${mode} ordinary links remain sequential boundaries in ${tree}`,async({page})=>{
      await mount(page,tree,mode,'ordinary')
      await check(page,'Tab','leading','products')
      await check(page,'Shift+Tab','trigger',null,[null])
    })
    test(`NavMenu ${mode} all-negative entries leave Tab to the browser in ${tree}`,async({page})=>{
      await mount(page,tree,mode,'all-negative')
      await check(page,'Tab','next','products',[],false)
    })
    test(`NavMenu ${mode} rechecks live tabindex before reverse boundary in ${tree}`,async({page})=>{
      await mount(page,tree,mode,'ordinary')
      await check(page,'Tab','leading','products')
      await page.evaluate(()=>{window.tabOrder.tabIndex('leading',-1);window.tabOrder.focus('first')})
      await check(page,'Shift+Tab','trigger',null,[null])
    })
    test(`NavMenu ${mode} arrows retain programmatic focus in ${tree}`,async({page})=>{
      await mount(page,tree,mode,'arrow')
      await check(page,'ArrowDown','leading','products',['products'])
      await check(page,'ArrowUp','trailing','products',['products'])
      await check(page,'Home','leading','products',['products'])
      await check(page,'End','trailing','products',['products'])
    })
  }
}
