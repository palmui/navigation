import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const presentation of ['inline','popover']){
    for(const scenario of ['select','tab-exit','open-down','open-up']){
      for(const handoff of ['none','application']){
        test(`native nav menu ${presentation} ${scenario} preserves ${handoff==='none'?'ordinary':'application'} focus in ${mode}`,async({page})=>{
          await page.evaluate(async({mode,presentation,scenario,handoff})=>{
            const {mountNavMenu}=await import('/dist/index.js')
            const outer=document.createElement('section'),outside=document.createElement('button')
            outside.textContent='External action';document.body.append(outer,outside)
            let scope=outer
            if(mode!=='document'){
              const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
              shadow.append(inner);scope=inner.attachShadow({mode})
            }
            const root=document.createElement('nav'),style=document.createElement('style')
            style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important}'
            scope.append(root,style)
            const first=document.createElement('button'),second=document.createElement('button'),third=document.createElement('button')
            first.id='first';first.textContent='Products';second.id='second';second.textContent='Docs';third.id='third';third.textContent='App target'
            const panel=document.createElement('div'),content=document.createElement('div')
            panel.id='panel';panel.append(content)
            const a=document.createElement('button'),z=document.createElement('button')
            a.textContent='First action';z.textContent='Last action';a.dataset.navValue='a';z.dataset.navValue='z'
            content.append(a,z);root.append(first,panel,second,third)
            const selections=[],values=[],opens=[]
            const target=scenario==='tab-exit'?outside:scenario==='select'?third:scenario==='open-down'?z:a
            const menu=mountNavMenu(root,[{value:'products',trigger:first,panel,content},{value:'docs',trigger:second},{value:'app',trigger:third}],{
              mode:presentation,
              onOpenChange(value){
                opens.push(value)
                if(handoff==='application'&&((scenario.startsWith('open-')&&value==='products')||(scenario==='tab-exit'&&value===null)))target.focus()
              },
              onSelect(value){selections.push(value);if(handoff==='application'&&scenario==='select')target.focus()},
              onValueChange(value){values.push(value)},
            })
            first.focus()
            if(!scenario.startsWith('open-')){menu.setOpen('products');(scenario==='select'?a:z).focus()}
            const ownRoot=root.getRootNode()
            const initial=scenario.startsWith('open-')?first:scenario==='select'?a:z
            if(ownRoot.activeElement!==initial)throw Error('Initial focus was not established')
            window.navMenuAudit={
              result:()=>({
                focus:document.activeElement===outside?'outside':ownRoot.activeElement===first?'first':ownRoot.activeElement===second?'second':ownRoot.activeElement===third?'third':ownRoot.activeElement===a?'a':ownRoot.activeElement===z?'z':'other',
                open:menu.open,value:menu.value,hidden:panel.hidden,expanded:first.getAttribute('aria-expanded'),selections,values,opens,
              }),
              destroy:()=>{menu.destroy();outer.remove();outside.remove();delete window.navMenuAudit},
            }
          },{mode,presentation,scenario,handoff})
          try{
            await page.keyboard.press({select:'Enter','tab-exit':'Tab','open-down':'ArrowDown','open-up':'ArrowUp'}[scenario])
            const opening=scenario.startsWith('open-')
            const focus={select:['first','third'],'tab-exit':['second','outside'],'open-down':['a','z'],'open-up':['z','a']}[scenario][handoff==='application'?1:0]
            expect(await page.evaluate(()=>window.navMenuAudit.result())).toEqual({
              focus,open:opening?'products':null,value:scenario==='select'?'a':null,
              hidden:!opening,expanded:String(opening),
              selections:scenario==='select'?['a']:[],values:scenario==='select'?['a']:[],opens:opening?['products']:[null],
            })
          }finally{await page.evaluate(()=>window.navMenuAudit?.destroy())}
        })
      }
    }

    test(`native nav menu ${presentation} retains the panel opened by a selection callback in ${mode}`,async({page})=>{
      const result=await page.evaluate(async({mode,presentation})=>{
        const {mountNavMenu}=await import('/dist/index.js')
        const outer=document.createElement('section');document.body.append(outer)
        let scope=outer
        if(mode!=='document'){
          const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
          shadow.append(inner);scope=inner.attachShadow({mode})
        }
        const root=document.createElement('nav'),style=document.createElement('style')
        style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important}'
        scope.append(root,style)
        const entries=['products','docs'].map(value=>{
          const trigger=document.createElement('button'),panel=document.createElement('div'),content=document.createElement('div'),action=document.createElement('button')
          trigger.id=value;trigger.textContent=value;panel.id=value+'-panel'
          action.textContent=value+' action';action.dataset.navValue=value+'-action'
          content.append(action);panel.append(content);root.append(trigger,panel)
          return {value,trigger,panel,content,action}
        })
        const [a,z]=entries,opens=[],selections=[],values=[]
        const menu=mountNavMenu(root,entries,{
          mode:presentation,onOpenChange:value=>opens.push(value),
          onSelect(value){selections.push(value);menu.setOpen('docs');z.action.focus()},
          onValueChange:value=>values.push(value),
        })
        try{
          a.trigger.focus();menu.setOpen('products');a.action.focus()
          if(root.getRootNode().activeElement!==a.action)throw Error('Initial focus was not established')
          a.action.click()
          return {
            open:menu.open,value:menu.value,focus:root.getRootNode().activeElement===z.action,
            expanded:entries.map(x=>x.trigger.getAttribute('aria-expanded')),hidden:entries.map(x=>x.panel.hidden),selections,values,opens,
          }
        }finally{menu.destroy();outer.remove()}
      },{mode,presentation})
      expect(result).toEqual({open:'docs',value:'products-action',focus:true,expanded:['false','true'],hidden:[true,false],selections:['products-action'],values:['products-action'],opens:[]})
    })
  }
}
