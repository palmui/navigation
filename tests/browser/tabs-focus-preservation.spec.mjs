import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/fixture.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const scenario of ['keyboard','panel-hidden']){
    for(const handoff of ['none','local','outer']){
      test(`native tabs preserve ${handoff==='none'?'ordinary tab focus':handoff+' application focus'} during ${scenario} in ${mode}`,async({page})=>{
        await page.evaluate(async({mode,scenario,handoff})=>{
          const {mountTabs}=await import('/dist/index.js')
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
