import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const scenario of ['escape','toggle','set-mobile']){
    for(const handoff of ['none','local','outer']){
      test(`responsive inline menu preserves ${handoff==='none'?'ordinary':handoff+' application'} focus on ${scenario} in ${mode}`,async({page})=>{
        await page.evaluate(async({mode,scenario,handoff})=>{
          const {mountResponsiveNavMenu}=await import('/dist/index.js')
          if(!customElements.get('audit-inline-host')){
            customElements.define('audit-inline-host',class extends HTMLElement{
              static observedAttributes=['hidden']
              attributeChangedCallback(name,oldValue,newValue){
                if(oldValue===null&&newValue!==null)this.onHide?.()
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
          const root=document.createElement('nav'),style=document.createElement('style')
          root.style.width='400px'
          style.textContent='[hidden]{display:none!important} audit-inline-host{display:block}'
          scope.append(root,style)
          const desktopHost=document.createElement('div'),content=document.createElement('div'),toggle=document.createElement('button'),inlineHost=document.createElement('audit-inline-host'),local=document.createElement('button'),sibling=document.createElement('span')
          toggle.textContent='Menu';inlineHost.id='audit-mobile';local.textContent='Local action';sibling.textContent='Sibling'
          const trigger=document.createElement('button');trigger.id='audit-entry';trigger.textContent='Entry'
          content.append(trigger);desktopHost.append(content,sibling);root.append(desktopHost,toggle,inlineHost,local)
          const changes=[];let reactions=0
          const target=handoff==='local'?local:outside
          const binding=mountResponsiveNavMenu({root,desktopHost,content,toggle,inlineHost},[{value:'entry',trigger}],{
            mobileMode:'inline',defaultMobileOpen:true,
            onMobileOpenChange(value){
              changes.push(value)
              if(!value&&scenario!=='set-mobile'&&handoff!=='none')target.focus()
            }
          })
          const ownRoot=root.getRootNode()
          trigger.focus()
          if(ownRoot.activeElement!==trigger||!binding.mobile||!binding.mobileOpen)throw Error('Initial mobile state not established')
          // The silent programmatic API can still cause synchronous DOM reactions.
          if(scenario==='set-mobile'&&handoff!=='none')inlineHost.onHide=()=>{reactions++;target.focus()}
          window.responsiveAudit={
            close:()=>scenario==='toggle'?toggle.click():binding.setMobileOpen(false),
            result:()=>({
              focus:document.activeElement===outside?'outer':ownRoot.activeElement===local?'local':ownRoot.activeElement===toggle?'toggle':'other',
              mobile:binding.mobile,mobileOpen:binding.mobileOpen,open:binding.open,
              hidden:inlineHost.hidden,expanded:toggle.getAttribute('aria-expanded'),
              sameContent:content.parentNode===inlineHost&&content.firstChild===trigger,
              changes,reactions,
            }),
            destroy:()=>{
              binding.destroy()
              const restored=content.parentNode===desktopHost&&content.nextSibling===sibling
              outer.remove();outside.remove();delete window.responsiveAudit
              return restored
            },
          }
        },{mode,scenario,handoff})
        try{
          if(scenario==='escape')await page.keyboard.press('Escape')
          else await page.evaluate(()=>window.responsiveAudit.close())
          expect(await page.evaluate(()=>window.responsiveAudit.result())).toEqual({
            focus:handoff==='none'?'toggle':handoff,
            mobile:true,mobileOpen:false,open:null,hidden:true,expanded:'false',sameContent:true,
            changes:scenario==='set-mobile'?[]:[false],
            reactions:scenario==='set-mobile'&&handoff!=='none'?1:0,
          })
          expect(await page.evaluate(()=>window.responsiveAudit.destroy())).toBe(true)
        }finally{await page.evaluate(()=>window.responsiveAudit?.destroy())}
      })
    }
  }
}
