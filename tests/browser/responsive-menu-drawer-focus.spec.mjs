import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

async function setup(page,mode,action){
  await page.evaluate(async({mode,action})=>{
    const {mountResponsiveNavMenu}=await import('/dist/index.js')
    customElements.define('drawer-focus-content',class extends HTMLElement{
      connectedCallback(){this.onMove?.()}
    })
    const outer=document.createElement('section'),outside=document.createElement('button')
    outside.textContent='Outside';document.body.append(outer,outside)
    let scope=outer
    if(mode!=='document'){
      const enclosing=outer.attachShadow({mode}),inner=document.createElement('section')
      enclosing.append(inner);scope=inner.attachShadow({mode})
    }
    const style=document.createElement('style')
    style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important} dialog{position:fixed} drawer-focus-content{display:block}'
    const root=document.createElement('nav')
    root.style.width='800px';scope.append(style,root)
    const desktopHost=document.createElement('div'),inlineHost=document.createElement('div')
    const content=document.createElement('drawer-focus-content'),toggle=document.createElement('button')
    const first=document.createElement('button'),second=document.createElement('button'),field=document.createElement('input')
    const local=document.createElement('button'),sibling=document.createElement('span')
    const dialog=document.createElement('dialog'),panel=document.createElement('div'),host=document.createElement('div')
    first.id='first';second.id='second';first.textContent='First';second.textContent='Second';field.value='preserved'
    toggle.textContent='Menu';inlineHost.id='inline';dialog.id='drawer';local.textContent='Local'
    panel.className='palm-ui-dialog__panel';panel.append(host);dialog.append(panel)
    content.append(first,second,field);desktopHost.append(content,sibling)
    root.append(desktopHost,toggle,inlineHost,dialog,local)
    const originalStyles=[document.documentElement.style.cssText,document.body.style.cssText]
    document.documentElement.style.setProperty('overflow-x','auto','important')
    document.body.style.setProperty('overflow-y','scroll')
    document.body.style.setProperty('padding-right','7px')
    const scroll=()=>[document.documentElement.style.cssText,document.body.style.cssText]
    const initialScroll=scroll(),changes=[]
    const menu=mountResponsiveNavMenu({root,desktopHost,content,toggle,inlineHost,drawer:{dialog,panel,host}},
      [{value:'first',trigger:first},{value:'second',trigger:second}],
      {onMobileOpenChange:value=>changes.push(value)})
    const active=()=>root.getRootNode().activeElement
    let reactions=0
    const focus=()=>document.activeElement===outside?'outer':
      active()===first?'first':active()===second?'second':active()===field?'field':
      active()===local?'local':active()===toggle?'toggle':'other'
    const read=()=>({
      mobile:menu.mobile,mobileOpen:menu.mobileOpen,focus:focus(),open:dialog.open,modal:dialog.matches(':modal'),
      locked:document.body.style.overflowY==='hidden',scrollRestored:JSON.stringify(scroll())===JSON.stringify(initialScroll),
      parent:content.parentNode===desktopHost?'desktop':content.parentNode===host?'drawer':'other',
      same:content.firstChild===first&&first.nextSibling===second&&second.nextSibling===field,
      order:content.nextSibling===sibling,field:field.value,desktopHidden:desktopHost.hidden,toggleHidden:toggle.hidden,
      expanded:toggle.getAttribute('aria-expanded'),changes:[...changes],reactions,
    })
    first.focus()
    root.style.width='400px';menu.refresh()
    window.drawerFocusAudit={
      read,
      togglePoint(){const {x,y,width,height}=toggle.getBoundingClientRect();return {x:x+width/2,y:y+height/2}},
      focusOrigin(origin){({first,second,field})[origin].focus()},
      transition(){
        content.onMove=()=>{
          reactions++
          if(action==='local')local.focus()
          else if(action==='outer')outside.focus()
        }
        root.style.width='800px';menu.refresh()
      },
      destroy(){
        content.onMove=undefined;menu.destroy()
        const restored=content.parentNode===desktopHost&&content.nextSibling===sibling&&!dialog.open
        outer.remove();outside.remove()
        document.documentElement.style.cssText=originalStyles[0];document.body.style.cssText=originalStyles[1]
        delete window.drawerFocusAudit
        return restored
      },
    }
  },{mode,action})
}

const cases=[]
for(const origin of ['first','second','field']){
  for(const action of ['normal','local','outer'])cases.push({origin,action,reopen:'pointer'})
  cases.push({origin,action:'normal',reopen:'keyboard'})
}
cases.push({origin:'toggle',action:'normal',reopen:'closed'})
for(const mode of ['document','open','closed'])for(const {origin,action,reopen} of cases){
  test('responsive drawer restores '+action+' focus in '+mode+' ('+origin+', '+reopen+')',async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await setup(page,mode,action)
    const read=()=>page.evaluate(()=>window.drawerFocusAudit.read())
    const point=await page.evaluate(()=>window.drawerFocusAudit.togglePoint())
    try{
      expect(await read()).toMatchObject({mobile:true,mobileOpen:false,focus:'toggle',parent:'drawer',same:true,changes:[]})
      if(reopen!=='closed'){
        await page.keyboard.press('Enter')
        await expect.poll(read).toMatchObject({mobileOpen:true,focus:'first',modal:true,locked:true,changes:[true]})
        await page.keyboard.press('Escape')
        await expect.poll(read).toMatchObject({mobileOpen:false,focus:'toggle',modal:false,scrollRestored:true,changes:[true,false]})
        if(reopen==='keyboard')await page.keyboard.press('Enter')
        else await page.mouse.click(point.x,point.y)
        await expect.poll(read).toMatchObject({mobileOpen:true,focus:'first',modal:true,locked:true,changes:[true,false,true]})
        await page.evaluate(origin=>window.drawerFocusAudit.focusOrigin(origin),origin)
        expect((await read()).focus).toBe(origin)
      }
      await page.evaluate(()=>window.drawerFocusAudit.transition())
      // Wait for native focus/visibility processing and ResizeObserver as well.
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      expect(await read()).toEqual({
        mobile:false,mobileOpen:false,focus:action==='normal'?'first':action,open:false,modal:false,locked:false,scrollRestored:true,
        parent:'desktop',same:true,order:true,field:'preserved',desktopHidden:false,toggleHidden:true,
        expanded:'false',changes:reopen==='closed'?[]:[true,false,true],reactions:1,
      })
      if(action==='normal'){
        await page.keyboard.press('Tab')
        expect((await read()).focus).toBe('second')
      }
      expect(await page.evaluate(()=>window.drawerFocusAudit.destroy())).toBe(true)
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.drawerFocusAudit?.destroy())}
  })
}
