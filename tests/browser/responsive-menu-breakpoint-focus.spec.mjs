import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const direction of ['to-mobile','to-desktop']){
    for(const action of ['normal','local','outer','outside-before']){
      test('responsive inline breakpoint preserves '+action+' focus in '+mode+' ('+direction+')',async({page})=>{
        const errors=[]
        page.on('pageerror',error=>errors.push(error.message))
        await page.evaluate(async({mode,direction,action})=>{
          const {mountResponsiveNavMenu}=await import('/dist/index.js')
          if(!customElements.get('audit-move-content')){
            customElements.define('audit-move-content',class extends HTMLElement{
              connectedCallback(){this.onMove?.()}
            })
          }
          const outer=document.createElement('section'),outside=document.createElement('button')
          document.body.append(outer,outside)
          outside.textContent='Outer'
          let scope=outer
          if(mode!=='document'){
            const enclosing=outer.attachShadow({mode}),inner=document.createElement('section')
            enclosing.append(inner);scope=inner.attachShadow({mode})
          }
          const style=document.createElement('style')
          style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important} audit-move-content{display:block}'
          const root=document.createElement('nav')
          root.style.width=direction==='to-mobile'?'900px':'400px'
          scope.append(style,root)
          const desktopHost=document.createElement('div'),inlineHost=document.createElement('div')
          const content=document.createElement('audit-move-content'),toggle=document.createElement('button')
          const local=document.createElement('button'),sibling=document.createElement('span')
          const trigger=document.createElement('button'),second=document.createElement('button'),field=document.createElement('input')
          inlineHost.id='mobile';toggle.textContent='Menu'
          trigger.id='entry';trigger.textContent='Entry';second.id='second';second.textContent='Second'
          local.textContent='Local';sibling.textContent='Sibling';field.value='preserved'
          content.append(trigger,second,field)
          desktopHost.append(content,sibling)
          root.append(desktopHost,toggle,inlineHost,local)
          const changes=[]
          let reactions=0
          const menu=mountResponsiveNavMenu({root,desktopHost,content,toggle,inlineHost},[
            {value:'entry',trigger},{value:'second',trigger:second}
          ],{mobileMode:'inline',defaultMobileOpen:true,onMobileOpenChange:value=>changes.push(value)})
          const active=()=>root.getRootNode().activeElement
          if(action==='outside-before')outside.focus()
          else trigger.focus()
          if(action==='outside-before'?document.activeElement!==outside:active()!==trigger)throw Error('Initial focus was not established')
          content.onMove=()=>{
            reactions++
            if(action==='local')local.focus()
            else if(action==='outer')outside.focus()
          }
          window.breakpointAudit={
            transition(){root.style.width=direction==='to-mobile'?'400px':'900px';menu.refresh()},
            read:()=>({
              mobile:menu.mobile,mobileOpen:menu.mobileOpen,
              focus:document.activeElement===outside?'outer':active()===local?'local':active()===trigger?'entry':active()===toggle?'toggle':'other',
              parent:content.parentNode===desktopHost?'desktop':content.parentNode===inlineHost?'inline':'other',
              same:content.firstChild===trigger&&content.lastChild===field,field:field.value,
              desktopHidden:desktopHost.hidden,inlineHidden:inlineHost.hidden,toggleHidden:toggle.hidden,
              expanded:toggle.getAttribute('aria-expanded'),changes:[...changes],reactions,
            }),
            destroy(){
              content.onMove=undefined;menu.destroy()
              const restored=content.parentNode===desktopHost&&content.nextSibling===sibling
              outer.remove();outside.remove();delete window.breakpointAudit
              return restored
            }
          }
        },{mode,direction,action})
        try{
          const read=()=>page.evaluate(()=>window.breakpointAudit.read())
          const mobile=direction==='to-mobile'
          const initial=await read()
          expect(initial).toEqual({
            mobile:!mobile,mobileOpen:!mobile&&action!=='outside-before',
            focus:action==='outside-before'?'outer':'entry',
            parent:mobile?'desktop':'inline',same:true,field:'preserved',
            desktopHidden:!mobile,inlineHidden:mobile||action==='outside-before',
            toggleHidden:mobile,expanded:String(!mobile&&action!=='outside-before'),
            changes:!mobile&&action==='outside-before'?[false]:[],reactions:0,
          })
          await page.evaluate(()=>window.breakpointAudit.transition())
          const expected={
            mobile,mobileOpen:mobile,
            focus:action==='normal'?(mobile?'toggle':'entry'):action==='local'?'local':'outer',
            parent:mobile?'inline':'desktop',same:true,field:'preserved',
            desktopHidden:mobile,inlineHidden:!mobile,toggleHidden:!mobile,expanded:String(mobile),
            changes:initial.changes,reactions:1,
          }
          expect(await read()).toEqual(expected)
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
          expect(await read()).toEqual(expected)
          expect(await page.evaluate(()=>window.breakpointAudit.destroy())).toBe(true)
          expect(errors).toEqual([])
        }finally{await page.evaluate(()=>window.breakpointAudit?.destroy())}
      })
    }
  }
}
