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
          const {onTreeRowRetirement}=await import('/tests/browser/tree-row-retirement.mjs')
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
            const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
            // Let the browser finish the initial native focus scroll before
            // deliberately moving the viewport away from the focused row.
            await frame();await frame()
            if(ownRoot.activeElement!==initial)throw Error('Initial focus was lost before setup scroll')
            const intendedTop=host.scrollHeight-host.clientHeight
            if(intendedTop<=0)throw Error('Expected a scrollable virtual viewport')
            host.scrollTop=intendedTop
            let candidate,position
            for(let attempt=0;attempt<25;attempt++){
              await frame()
              const end=host.querySelector('[aria-label="Row 299"]')
              // Measuring newly mounted rows can change the total height.
              // Require the requested end offset, or its new clamped value,
              // rather than chasing a moving maximum with extra scroll writes.
              const top=host.scrollTop
              const reached=top>=Math.min(intendedTop,host.scrollHeight-host.clientHeight)-1
              if(reached&&end&&ownRoot.activeElement===initial){
                if(end===candidate&&Math.abs(top-position)<=1){retained=end;break}
                candidate=end;position=top
              }else candidate=undefined
            }
            if(!retained)throw Error('End row was not retained at the settled scroll position before navigation')
          }
          let retirements=0
          const disarm=handoff?onTreeRowRetirement(initial,()=>{retirements++;outside.focus()}):undefined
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
                retirements,
              }
            },
            destroy:()=>{disarm?.();tree.destroy();outer.remove();outside.remove();delete window.treeFocusAudit},
          }
        },{mode,scenario,virtual,handoff})
        try{
          if(scenario==='collapse')await page.evaluate(()=>window.treeFocusAudit.collapse())
          else await page.keyboard.press('End')
          expect(await page.evaluate(()=>window.treeFocusAudit.result())).toEqual({
            focus:handoff?'outside':'target',
            removed:true,targetState:true,retained:true,
            tabStops:[scenario==='collapse'?'Parent':'Row 299'],
            retirements:handoff?1:0,
          })
        }finally{await page.evaluate(()=>window.treeFocusAudit?.destroy())}
      })
    }
  }
}
