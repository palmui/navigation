import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/fixture.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

const callbackScenarios=['keyboard','keyboard-end']
const removalScenarios=['set-page','keyboard-removal','set-total']
for(const mode of ['document','open','closed']){
  for(const scenario of [...callbackScenarios,...removalScenarios]){
    for(const handoff of ['none','local','outer']){
      test(`native pagination preserves ${handoff==='none'?'ordinary page focus':handoff+' application focus'} during ${scenario} in ${mode}`,async({page})=>{
        await page.evaluate(async({mode,scenario,handoff,callbackScenarios,removalScenarios})=>{
          const {mountPagination}=await import('/dist/index.js')
          const {onElementRetirement}=await import('/tests/browser/element-retirement.mjs')
          const outer=document.createElement('section'),outside=document.createElement('button')
          outside.textContent='External action';document.body.append(outer,outside)
          let scope=outer
          if(mode!=='document'){
            const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
            shadow.append(inner);scope=inner.attachShadow({mode})
          }
          const local=document.createElement('button'),root=document.createElement('nav')
          local.textContent='Local action';scope.append(root,local)
          const changes=[];let reactions=0
          const target=handoff==='local'?local:outside
          const pagination=mountPagination(root,{
            total:20,page:scenario==='set-total'?20:4,
            onChange(value){
              changes.push(value)
              if(handoff!=='none'&&callbackScenarios.includes(scenario))target.focus()
            }
          })
          const ownRoot=root.getRootNode(),initial=root.querySelector('[aria-current="page"]')
          initial.focus()
          if(ownRoot.activeElement!==initial)throw Error('Initial focus was not established')
          const disarm=handoff!=='none'&&removalScenarios.includes(scenario)
            ?onElementRetirement(initial,()=>{reactions++;target.focus()}):undefined
          window.paginationFocusAudit={
            setPage:()=>pagination.setPage(12),
            setTotal:()=>pagination.setTotal(12),
            result:()=>({
              focus:document.activeElement===outside?'outer':ownRoot.activeElement===local?'local':ownRoot.activeElement===root.querySelector('[aria-current="page"]')?'page':'other',
              selection:pagination.page,total:pagination.total,changes,
              current:[...root.querySelectorAll('[aria-current="page"]')].map(element=>Number(element.dataset.page)),
              removed:!root.contains(initial),status:root.querySelector('[role=status]').textContent,reactions,
            }),
            destroy:()=>{disarm?.();pagination.destroy();outer.remove();outside.remove();delete window.paginationFocusAudit},
          }
        },{mode,scenario,handoff,callbackScenarios,removalScenarios})
        try{
          if(scenario==='keyboard')await page.keyboard.press('ArrowRight')
          else if(scenario.startsWith('keyboard-'))await page.keyboard.press('End')
          else if(scenario==='set-page')await page.evaluate(()=>window.paginationFocusAudit.setPage())
          else await page.evaluate(()=>window.paginationFocusAudit.setTotal())
          const current=scenario==='keyboard'?5:scenario.startsWith('keyboard-')?20:12
          const total=scenario==='set-total'?12:20
          expect(await page.evaluate(()=>window.paginationFocusAudit.result())).toEqual({
            focus:handoff==='none'?'page':handoff,
            selection:current,total,changes:scenario.startsWith('keyboard')?[current]:[],
            current:[current],removed:scenario!=='keyboard',status:`Page ${current} of ${total}`,
            reactions:handoff!=='none'&&removalScenarios.includes(scenario)?1:0,
          })
        }finally{await page.evaluate(()=>window.paginationFocusAudit?.destroy())}
      })
    }
  }
}
