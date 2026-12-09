import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/fixture.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const [scenario,virtual] of [['collapse',false],['collapse',true],['end',true],['retained-end',true]]){
    for(const handoff of [false,true]){
      test(`native tree ${scenario} in ${mode} (${virtual?'virtual':'regular'}) ${handoff?'respects application focus':'restores tree focus'}`,async({page})=>{
        await page.evaluate(async({mode,scenario,virtual,handoff})=>{
          const {mountTreeView}=await import('/dist/index.js')
          const outer=document.createElement('section'),outside=document.createElement('button')
          outside.textContent='External action';document.body.append(outer,outside)
          let scope=outer
          if(mode!=='document'){
            const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
            shadow.append(inner);scope=inner.attachShadow({mode})
          }
          const host=document.createElement('div'),style=document.createElement('style')
          host.className='tree-focus-audit';host.style.width='280px'
          style.textContent=`
            .tree-focus-audit [role=treeitem]{display:block;height:56px;box-sizing:border-box}
            .tree-focus-audit[data-virtual]{overflow:auto;display:block}
            .tree-focus-audit[data-virtual] .palm-ui-tree__window{position:relative;display:block}
            .tree-focus-audit[data-virtual] .palm-ui-tree__item{position:absolute;inset-inline:0;height:56px;padding:0;gap:0;display:block}
          `
          scope.append(style,host)
          const collapse=scenario==='collapse'
          const nodes=collapse
            ?[{id:'p',label:'Parent',children:[{id:'c',label:'Child'}]},{id:'other',label:'Other'}]
            :Array.from({length:300},(_,i)=>({id:String(i),label:'Row '+i}))
          const tree=mountTreeView(host,{nodes,expanded:collapse?['p']:[],...(virtual?{virtual:{height:240}}:{})})
          const ownRoot=host.getRootNode()
          const initial=host.querySelector(collapse?'[aria-label="Child"]':'[aria-label="Row 0"]')
          initial.focus()
          if(ownRoot.activeElement!==initial)throw Error('Initial focus was not established')
          let retained
          if(scenario==='retained-end'){
            host.scrollTop=host.scrollHeight
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
            retained=host.querySelector('[aria-label="Row 299"]')
            if(!retained)throw Error('End row was not retained before navigation')
          }
          let blur=0
          if(handoff)initial.addEventListener('blur',()=>{blur++;outside.focus()},{once:true})
          window.treeFocusAudit={
            collapse:()=>tree.setExpanded([]),
            result:()=>{
              const target=host.querySelector(collapse?'[aria-label="Parent"]':'[aria-label="Row 299"]')
              return {
                focus:document.activeElement===outside?'outside':ownRoot.activeElement===target?'target':'other',
                removed:!host.contains(initial),
                targetState:collapse?target.getAttribute('aria-expanded')==='false':!!target,
                retained:scenario!=='retained-end'||target===retained,
                tabStops:[...host.querySelectorAll('[role=treeitem]')].filter(row=>row.tabIndex===0).map(row=>row.getAttribute('aria-label')),
                blur,
              }
            },
            destroy:()=>{tree.destroy();outer.remove();outside.remove();delete window.treeFocusAudit},
          }
        },{mode,scenario,virtual,handoff})
        try{
          if(scenario==='collapse')await page.evaluate(()=>window.treeFocusAudit.collapse())
          else await page.keyboard.press('End')
          expect(await page.evaluate(()=>window.treeFocusAudit.result())).toEqual({
            focus:handoff?'outside':'target',
            removed:true,targetState:true,retained:true,
            tabStops:[scenario==='collapse'?'Parent':'Row 299'],
            blur:handoff?1:0,
          })
        }finally{await page.evaluate(()=>window.treeFocusAudit?.destroy())}
      })
    }
  }
}
